import { Wifi, WifiOff } from "lucide-react";
import type { BallRecord, MatchRecord } from "../types";

interface Props {
  match: MatchRecord | null;
  recentBalls: BallRecord[];
  status: "connecting" | "live" | "offline";
  simulateOffline: boolean;
  onToggleOffline: () => void;
  caughtUpNotice: string | null;
}

function ballBadge(ball: BallRecord) {
  if (ball.isWicket) return { label: "W", cls: "bg-rose-500 text-white" };
  if (ball.extraType) return { label: ball.extraType, cls: "bg-purple-500/80 text-white" };
  if (ball.runs === 6) return { label: "6", cls: "bg-amber-400 text-slate-950 font-bold" };
  if (ball.runs === 4) return { label: "4", cls: "bg-sky-400 text-slate-950 font-bold" };
  return { label: String(ball.runs), cls: "bg-slate-800 text-slate-200" };
}

export function Scoreboard({
  match,
  recentBalls,
  status,
  simulateOffline,
  onToggleOffline,
  caughtUpNotice,
}: Props) {
  const overs = match ? match.overNum + match.ballInOver / 6 : 0;
  const crr = match && overs > 0 ? (match.runs / overs).toFixed(2) : "0.00";
  const latest = recentBalls[0];

  return (
    <div className="sticky top-0 z-20 border-b border-slate-800 bg-slate-900/95 backdrop-blur px-4 py-3">
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
              status === "live"
                ? "bg-emerald-500/20 text-emerald-300"
                : status === "connecting"
                ? "bg-amber-500/20 text-amber-300"
                : "bg-rose-500/20 text-rose-300"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                status === "live" ? "bg-emerald-400 animate-pulse" : "bg-rose-400"
              }`}
            />
            {status === "live" ? "LIVE" : status === "connecting" ? "SYNCING" : "OFFLINE"}
          </span>
          <span className="text-xs text-slate-400 truncate max-w-[160px]">
            {match?.title ?? "Loading match..."}
          </span>
        </div>

        <button
          onClick={onToggleOffline}
          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
            simulateOffline
              ? "border-rose-500/50 bg-rose-500/20 text-rose-200"
              : "border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700"
          }`}
          title="Test lossless WebSocket catch-up"
        >
          {simulateOffline ? <WifiOff className="w-3 h-3" /> : <Wifi className="w-3 h-3" />}
          {simulateOffline ? "Go Online" : "Drop Net"}
        </button>
      </div>

      {caughtUpNotice && (
        <div className="mb-2 rounded-lg bg-emerald-500/15 border border-emerald-500/30 px-3 py-1.5 text-xs text-emerald-300">
          {caughtUpNotice}
        </div>
      )}

      <div className="flex items-baseline justify-between">
        <div>
          <span className="text-sm font-semibold text-emerald-400 mr-2">
            {match?.battingTeam ?? "IND"}
          </span>
          <span className="text-3xl font-extrabold tracking-tight text-white">
            {match ? `${match.runs}/${match.wickets}` : "--/-"}
          </span>
          <span className="ml-2 text-sm text-slate-400">
            ({match ? `${match.overNum}.${match.ballInOver}` : "0.0"} ov)
          </span>
        </div>

        <div className="text-right text-xs text-slate-400">
          <div>
            CRR <span className="font-semibold text-slate-200">{crr}</span>
          </div>
          {match?.target && (
            <div className="text-amber-300">
              Need {Math.max(match.target - match.runs, 0)}
            </div>
          )}
        </div>
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-2">
        <div className="text-[11px] text-slate-400 truncate">
          {latest ? `${latest.batter} vs ${latest.bowler}` : "Waiting for next ball..."}
        </div>
        <div className="flex items-center gap-1">
          {recentBalls
            .slice(0, 6)
            .reverse()
            .map((b) => {
              const { label, cls } = ballBadge(b);
              return (
                <span
                  key={b.seq}
                  className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] ${cls}`}
                >
                  {label}
                </span>
              );
            })}
        </div>
      </div>
    </div>
  );
}
