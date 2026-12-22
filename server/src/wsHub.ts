import type { IncomingMessage, Server as HttpServer } from "node:http";
import { WebSocket, WebSocketServer } from "ws";
import { getBallsSince } from "./db.js";
import type { BallRecord, ChatRecord, LeaderboardEntry } from "./types.js";

interface TrackedSocket extends WebSocket {
    matchId: string;
    lastSentSeq: number;
    isAlive: boolean;
}

class WsHub {
    private wss: WebSocketServer | null = null;
    private clientsByMatch = new Map<string, Set<TrackedSocket>>();
    private heartbeatTimer: NodeJS.Timeout | null = null;

    attach(server: HttpServer): void {
        this.wss = new WebSocketServer({ server, path: "/ws" });

        this.wss.on("connection", (ws: WebSocket, req: IncomingMessage) => {
            const socket = ws as TrackedSocket;
            const url = new URL(req.url ?? "/ws", "http://localhost");
            const matchId = url.searchParams.get("matchId") || "demo";
            const sinceRaw = Number(url.searchParams.get("since") ?? "0");
            const since =
                Number.isFinite(sinceRaw) && sinceRaw >= 0
                    ? Math.floor(sinceRaw)
                    : 0;

            socket.matchId = matchId;
            socket.lastSentSeq = since;
            socket.isAlive = true;

            socket.on("pong", () => {
                socket.isAlive = true;
            });

            // Register before replay so no live ball is missed during handoff
            if (!this.clientsByMatch.has(matchId)) {
                this.clientsByMatch.set(matchId, new Set());
            }
            this.clientsByMatch.get(matchId)!.add(socket);

            // Replay all missed balls strictly after `since`
            const missedBalls = getBallsSince(matchId, since);
            for (const ball of missedBalls) {
                this.sendBallToSocket(socket, ball);
            }

            socket.on("close", () => {
                this.clientsByMatch.get(matchId)?.delete(socket);
            });

            socket.on("error", () => {
                this.clientsByMatch.get(matchId)?.delete(socket);
            });
        });

        // Clean up stale mobile connections every 30s
        this.heartbeatTimer = setInterval(() => {
            if (!this.wss) return;
            for (const client of this.wss.clients) {
                const s = client as TrackedSocket;
                if (!s.isAlive) {
                    s.terminate();
                    continue;
                }
                s.isAlive = false;
                s.ping();
            }
        }, 30_000);
    }

    private sendBallToSocket(socket: TrackedSocket, ball: BallRecord): void {
        if (socket.readyState !== WebSocket.OPEN) return;
        if (ball.seq <= socket.lastSentSeq) return; // Deduplicate replay/live overlap
        socket.lastSentSeq = ball.seq;
        socket.send(
            JSON.stringify({
                type: "ball",
                ...ball,
            }),
        );
    }

    broadcastBall(ball: BallRecord): void {
        const clients = this.clientsByMatch.get(ball.matchId);
        if (!clients) return;
        for (const socket of clients) {
            this.sendBallToSocket(socket, ball);
        }
    }

    broadcastChat(chat: ChatRecord): void {
        this.broadcastRaw(chat.matchId, { type: "chat", message: chat });
    }

    broadcastLeaderboard(
        matchId: string,
        leaderboard: LeaderboardEntry[],
    ): void {
        this.broadcastRaw(matchId, { type: "leaderboard", leaderboard });
    }

    broadcastPredictionResult(
        matchId: string,
        payload: {
            innings: number;
            over: number;
            totalRuns: number;
            winningBucket: string;
        },
    ): void {
        this.broadcastRaw(matchId, { type: "prediction_result", ...payload });
    }

    private broadcastRaw(matchId: string, payload: unknown): void {
        const clients = this.clientsByMatch.get(matchId);
        if (!clients) return;
        const raw = JSON.stringify(payload);
        for (const socket of clients) {
            if (socket.readyState === WebSocket.OPEN) {
                socket.send(raw);
            }
        }
    }

    close(): void {
        if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
        this.wss?.close();
    }
}

export const wsHub = new WsHub();
