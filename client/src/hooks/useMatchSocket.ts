import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import type { BallRecord, ChatRecord, LeaderboardEntry, MatchRecord } from "../types";

export function useMatchSocket(matchId: string, simulateOffline: boolean) {
  const [match, setMatch] = useState<MatchRecord | null>(null);
  const [balls, setBalls] = useState<BallRecord[]>([]);
  const [chat, setChat] = useState<ChatRecord[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [status, setStatus] = useState<"connecting" | "live" | "offline">("connecting");
  const [caughtUpNotice, setCaughtUpNotice] = useState<string | null>(null);

  const lastSeqRef = useRef<number>(0);
  const seenSeqsRef = useRef<Set<number>>(new Set());
  const wasOfflineRef = useRef<boolean>(false);

  // Initial REST bootstrap for match metadata, chat, and leaderboard
  useEffect(() => {
    let active = true;
    Promise.all([api.getMatches(), api.getChat(matchId), api.getLeaderboard(matchId)])
      .then(([mRes, cRes, lRes]) => {
        if (!active) return;
        const found = mRes.matches.find((m) => m.id === matchId) ?? mRes.matches[0] ?? null;
        setMatch(found);
        setChat(cRes.messages);
        setLeaderboard(lRes.leaderboard);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [matchId]);

  // Native WebSocket with automatic lossless catch-up via ?since=<lastSeq>
  useEffect(() => {
    if (simulateOffline) {
      wasOfflineRef.current = true;
      setStatus("offline");
      return;
    }

    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let closedByCleanup = false;
    let attempt = 0;

    const connect = () => {
      if (closedByCleanup) return;
      setStatus("connecting");

      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const url = `${proto}//${window.location.host}/ws?matchId=${encodeURIComponent(
        matchId
      )}&since=${lastSeqRef.current}`;

      ws = new WebSocket(url);
      let replayedCount = 0;

      ws.onopen = () => {
        attempt = 0;
        setStatus("live");
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === "ball" && typeof msg.seq === "number") {
            if (seenSeqsRef.current.has(msg.seq)) return;
            seenSeqsRef.current.add(msg.seq);
            lastSeqRef.current = Math.max(lastSeqRef.current, msg.seq);

            if (wasOfflineRef.current) {
              replayedCount += 1;
              setCaughtUpNotice(`Reconnected — caught up ${replayedCount} missed ball${replayedCount > 1 ? "s" : ""}`);
              window.setTimeout(() => setCaughtUpNotice(null), 4000);
            }

            setBalls((prev) => [msg as BallRecord, ...prev].slice(0, 120));
            // Keep match metadata fresh on each ball
            api
              .getMatches()
              .then((res) => {
                const found = res.matches.find((m) => m.id === matchId);
                if (found) setMatch(found);
              })
              .catch(() => {});
          } else if (msg.type === "chat" && msg.message) {
            setChat((prev) => {
              if (prev.some((c) => c.id === msg.message.id)) return prev;
              return [...prev, msg.message as ChatRecord].slice(-80);
            });
          } else if (msg.type === "leaderboard" && Array.isArray(msg.leaderboard)) {
            setLeaderboard(msg.leaderboard);
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = () => {
        if (closedByCleanup) return;
        wasOfflineRef.current = true;
        setStatus("offline");
        const delay = Math.min(1000 * 2 ** attempt, 5000);
        attempt += 1;
        reconnectTimer = window.setTimeout(connect, delay);
      };
    };

    connect();

    return () => {
      closedByCleanup = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [matchId, simulateOffline]);

  return { match, balls, chat, leaderboard, status, caughtUpNotice, setLeaderboard };
}
