import { Router } from "express";
import bcrypt from "bcryptjs";
import {
    requireAdmin,
    requireAuth,
    signToken,
    type AuthRequest,
} from "./auth.js";
import {
    db,
    getBallsSince,
    getLeaderboard,
    getMatchById,
    getRecentBalls,
    getRecentChat,
    listMatches,
    mapUser,
} from "./db.js";
import { answerMatchQuestion, moderateChatMessage } from "./llm.js";
import { simulateBall } from "./simulator.js";
import type { PredictionBucket } from "./types.js";
import { wsHub } from "./wsHub.js";

export const apiRouter = Router();

const VALID_BUCKETS = new Set<PredictionBucket>(["0-5", "6-10", "11+"]);

// 1. Health check
apiRouter.get("/health", (_req, res) => {
    res.json({ status: "ok" });
});

// 2. Auth: Signup & Login
apiRouter.post("/auth/signup", (req, res) => {
    const { email, password, name } = req.body ?? {};
    if (
        typeof email !== "string" ||
        typeof password !== "string" ||
        typeof name !== "string" ||
        !email.includes("@") ||
        password.length < 4 ||
        name.trim().length < 1
    ) {
        res.status(400).json({
            error: "Valid email, name, and password (min 4 chars) required",
        });
        return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existing = db
        .prepare("SELECT id FROM users WHERE email = ?")
        .get(normalizedEmail);
    if (existing) {
        res.status(409).json({ error: "Email already registered" });
        return;
    }

    const hash = bcrypt.hashSync(password, 10);
    const info = db
        .prepare(
            "INSERT INTO users (email, password_hash, name, role) VALUES (?, ?, ?, 'user')",
        )
        .run(normalizedEmail, hash, name.trim());

    const row = db
        .prepare("SELECT * FROM users WHERE id = ?")
        .get(info.lastInsertRowid);
    const user = mapUser(row);
    const token = signToken(user);

    res.status(201).json({ token, user });
});

apiRouter.post("/auth/login", (req, res) => {
    const { email, password } = req.body ?? {};
    if (typeof email !== "string" || typeof password !== "string") {
        res.status(400).json({ error: "Email and password required" });
        return;
    }

    const row = db
        .prepare("SELECT * FROM users WHERE email = ?")
        .get(email.trim().toLowerCase()) as any;
    if (!row || !bcrypt.compareSync(password, row.password_hash)) {
        res.status(401).json({ error: "Invalid email or password" });
        return;
    }

    const user = mapUser(row);
    const token = signToken(user);
    res.json({ token, user });
});

// 3. Matches & Balls catch-up
apiRouter.get("/matches", (_req, res) => {
    res.json({ matches: listMatches() });
});

apiRouter.get("/matches/:id/balls", (req, res) => {
    const match = getMatchById(String(req.params.id));
    if (!match) {
        res.status(404).json({ error: "Match not found" });
        return;
    }
    const sinceRaw = Number(req.query.since ?? 0);
    const since =
        Number.isFinite(sinceRaw) && sinceRaw >= 0 ? Math.floor(sinceRaw) : 0;
    const balls = getBallsSince(match.id, since);
    res.json({ balls });
});

// 4. Predictions
apiRouter.post(
    "/matches/:id/predictions",
    requireAuth,
    (req: AuthRequest, res) => {
        const match = getMatchById(String(req.params.id));
        if (!match) {
            res.status(404).json({ error: "Match not found" });
            return;
        }

        const { innings, over, bucket } = req.body ?? {};
        const inningsNum = Number(innings);
        const overNum = Number(over);

        if (!Number.isInteger(inningsNum) || inningsNum < 1 || inningsNum > 2) {
            res.status(400).json({ error: "innings must be 1 or 2" });
            return;
        }
        if (!Number.isInteger(overNum) || overNum < 0) {
            res.status(400).json({
                error: "over must be a non-negative integer",
            });
            return;
        }
        if (!VALID_BUCKETS.has(bucket)) {
            res.status(400).json({
                error: "bucket must be one of: 0-5, 6-10, 11+",
            });
            return;
        }

        db.prepare(
            `
    INSERT INTO predictions (match_id, user_id, innings, over_num, bucket, status, points_awarded)
    VALUES (?, ?, ?, ?, ?, 'pending', 0)
    ON CONFLICT(match_id, user_id, innings, over_num)
    DO UPDATE SET bucket = excluded.bucket, status = 'pending', points_awarded = 0
  `,
        ).run(match.id, req.user!.id, inningsNum, overNum, bucket);

        res.status(201).json({
            prediction: {
                matchId: match.id,
                userId: req.user!.id,
                innings: inningsNum,
                over: overNum,
                bucket,
                status: "pending",
            },
        });
    },
);

// 5. Leaderboard
apiRouter.get("/matches/:id/leaderboard", (req, res) => {
    const match = getMatchById(String(req.params.id));
    if (!match) {
        res.status(404).json({ error: "Match not found" });
        return;
    }
    res.json({ leaderboard: getLeaderboard(match.id) });
});

// 6. Fan Chat (GET history + POST moderated message)
apiRouter.get("/matches/:id/chat", (req, res) => {
    const match = getMatchById(String(req.params.id));
    if (!match) {
        res.status(404).json({ error: "Match not found" });
        return;
    }
    res.json({ messages: getRecentChat(match.id) });
});

apiRouter.post(
    "/matches/:id/chat",
    requireAuth,
    async (req: AuthRequest, res) => {
        const match = getMatchById(String(req.params.id));
        if (!match) {
            res.status(404).json({ error: "Match not found" });
            return;
        }

        const text =
            typeof req.body?.text === "string" ? req.body.text.trim() : "";
        if (!text || text.length > 300) {
            res.status(400).json({
                error: "text must be between 1 and 300 characters",
            });
            return;
        }

        const moderation = await moderateChatMessage(text);
        if (!moderation.allowed) {
            res.status(400).json({
                error: moderation.reason ?? "Message blocked by moderation",
            });
            return;
        }

        const createdAt = new Date().toISOString();
        const info = db
            .prepare(
                "INSERT INTO chat_messages (match_id, user_id, user_name, text, created_at) VALUES (?, ?, ?, ?, ?)",
            )
            .run(match.id, req.user!.id, req.user!.name, text, createdAt);

        const message = {
            id: Number(info.lastInsertRowid),
            matchId: match.id,
            userId: req.user!.id,
            userName: req.user!.name,
            text,
            createdAt,
        };

        wsHub.broadcastChat(message);
        res.status(201).json({ message });
    },
);

// 7. Ask the Match (AI Q&A)
apiRouter.post("/matches/:id/ask", async (req, res) => {
    const match = getMatchById(String(req.params.id));
    if (!match) {
        res.status(404).json({ error: "Match not found" });
        return;
    }

    const question =
        typeof req.body?.question === "string" ? req.body.question.trim() : "";
    if (!question || question.length > 400) {
        res.status(400).json({ error: "question is required (max 400 chars)" });
        return;
    }

    const recentBalls = getRecentBalls(match.id, 18);
    const answer = await answerMatchQuestion(question, match, recentBalls);
    res.json({ answer });
});

// 8. Admin-only manual ball simulation
apiRouter.post("/matches/:id/simulate", requireAdmin, async (req, res) => {
    const match = getMatchById(String(req.params.id));
    if (!match) {
        res.status(404).json({ error: "Match not found" });
        return;
    }

    const ball = await simulateBall(match.id);
    res.json({ ball });
});
