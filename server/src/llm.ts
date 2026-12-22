import { config } from "./config.js";
import type { BallRecord, MatchRecord } from "./types.js";

const BLOCKED_TERMS = [
    "fuck",
    "shit",
    "bitch",
    "asshole",
    "bastard",
    "idiot",
    "kill yourself",
    "scam link",
];

async function callGemini(
    prompt: string,
    timeoutMs: number,
): Promise<string | null> {
    if (!config.geminiApiKey) return null;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
            config.geminiModel,
        )}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;

        const resp = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: {
                    temperature: 0.7,
                    maxOutputTokens: 160,
                },
            }),
        });

        if (!resp.ok) {
            console.error(
                "[gemini] API error:",
                resp.status,
                await resp.text(),
            );
            return null;
        }
        const data = (await resp.json()) as any;
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        return typeof text === "string" ? text.trim() : null;
    } catch {
        return null;
    } finally {
        clearTimeout(timer);
    }
}

export function fallbackCommentary(ball: {
    runs: number;
    extras: number;
    extraType: "WD" | "NB" | null;
    isWicket: boolean;
    wicketType: string | null;
    batter: string;
    bowler: string;
    over: number;
    ballInOver: number;
}): string {
    if (ball.isWicket) {
        return `OUT! ${ball.bowler} strikes — ${ball.batter} is ${ball.wicketType ?? "dismissed"}! Huge roar around the stadium.`;
    }
    if (ball.extraType === "WD") {
        return `Wide ball from ${ball.bowler}, drifting down leg. Extra run added and the ball has to be re-bowled.`;
    }
    if (ball.extraType === "NB") {
        return `No-ball! ${ball.bowler} oversteps — ${ball.batter} picks up ${ball.runs} off it and a free hit is coming up.`;
    }
    if (ball.runs === 6) {
        return `SIX! ${ball.batter} launches ${ball.bowler} high over deep mid-wicket into the stands!`;
    }
    if (ball.runs === 4) {
        return `FOUR! Crisp timing from ${ball.batter}, threading the gap past cover off ${ball.bowler}.`;
    }
    if (ball.runs === 0) {
        return `Dot ball. Tight line from ${ball.bowler}, ${ball.batter} defends solidly back down the pitch.`;
    }
    return `${ball.runs} run${ball.runs > 1 ? "s" : ""} taken — ${ball.batter} works ${ball.bowler} into the outfield for smart strike rotation.`;
}

export async function generateCommentary(
    ball: {
        runs: number;
        extras: number;
        extraType: "WD" | "NB" | null;
        isWicket: boolean;
        wicketType: string | null;
        batter: string;
        bowler: string;
        over: number;
        ballInOver: number;
        scoreText: string;
    },
    match: MatchRecord,
): Promise<string> {
    const fallback = fallbackCommentary(ball);
    // Call Gemini only on big moments (4s, 6s, wickets) to save free-tier quota for Ask AI & chat moderation
    const isBigMoment = ball.isWicket || ball.runs === 4 || ball.runs === 6;
    if (!config.geminiApiKey || !isBigMoment) return fallback;

    const prompt = `Write one energetic, broadcast-style cricket commentary sentence (max 22 words) for this ball:
Match: ${match.title}, Innings ${match.innings}, Score: ${ball.scoreText}, Over ${ball.over}.${ball.ballInOver}.
Bowler: ${ball.bowler}, Batter: ${ball.batter}, Runs: ${ball.runs}, Extras: ${ball.extras} (${ball.extraType ?? "none"}), Wicket: ${ball.isWicket ? ball.wicketType : "no"}.
Return only the commentary sentence.`;

    const aiText = await callGemini(prompt, 1500);
    return aiText || fallback;
}

export async function moderateChatMessage(
    text: string,
): Promise<{ allowed: boolean; reason?: string }> {
    const lower = text.toLowerCase();
    for (const term of BLOCKED_TERMS) {
        if (lower.includes(term)) {
            return {
                allowed: false,
                reason: "Message blocked by moderation filter.",
            };
        }
    }

    if (!config.geminiApiKey) {
        return { allowed: true };
    }

    const prompt = `You are a sports fan-chat moderator. Reply with ONLY "ALLOW" or "BLOCK".
Block hate speech, slurs, harassment, threats, explicit spam, or severe profanity. Allow enthusiastic cricket banter.
Message: "${text.replace(/"/g, "'")}"`;

    const verdict = await callGemini(prompt, 2500);
    if (verdict && verdict.toUpperCase().startsWith("BLOCK")) {
        return { allowed: false, reason: "Message flagged by AI moderator." };
    }
    return { allowed: true };
}

export async function answerMatchQuestion(
    question: string,
    match: MatchRecord,
    recentBalls: BallRecord[],
): Promise<string> {
    const oversBowled = match.overNum + match.ballInOver / 6;
    const runRate =
        oversBowled > 0 ? (match.runs / oversBowled).toFixed(2) : "0.00";
    const lastBall = recentBalls[recentBalls.length - 1];

    const contextLines = recentBalls
        .slice(-10)
        .map(
            (b) =>
                `#${b.seq} (${b.over}.${b.ballInOver}): ${b.bowler} to ${b.batter} — ${
                    b.isWicket
                        ? "WICKET"
                        : b.extraType
                          ? `${b.extraType}+${b.runs}`
                          : `${b.runs} runs`
                } (${b.scoreText})`,
        );

    const prompt = `You are Krikbuzz Live's AI match analyst (spell it "Krikbuzz", not "Cricbuzz"). This is a simulated live demo match. Answer the fan's question concisely (2-3 sentences max) using ONLY the live match state below.

Match: ${match.title}
Innings: ${match.innings} | Batting: ${match.battingTeam} vs Bowling: ${match.bowlingTeam}
Score: ${match.runs}/${match.wickets} in ${match.overNum}.${match.ballInOver} overs (CRR: ${runRate})${
        match.target ? ` | Target: ${match.target}` : ""
    }
Recent balls:
${contextLines.join("\n")}

Fan question: ${question}`;

    const aiAnswer = await callGemini(prompt, 8000);
    if (aiAnswer) return aiAnswer;

    // Grounded deterministic fallback when Gemini is unavailable or rate-limited
    const q = question.toLowerCase().trim();
    if (/^(hi|hello|hey)\b/.test(q)) {
        return `Hey! Welcome to Krikbuzz Live. ${match.battingTeam} are currently ${match.runs}/${match.wickets} after ${match.overNum}.${match.ballInOver} overs (CRR ${runRate}). Ask me anything about the match!`;
    }
    if (q.includes("who are you")) {
        return `I'm Krikbuzz Live's AI match analyst, tracking this live simulated ${match.title} match ball-by-ball (${match.battingTeam} ${match.runs}/${match.wickets} in ${match.overNum}.${match.ballInOver} ov).`;
    }
    if (q.includes("run rate") || q.includes("crr")) {
        return `${match.battingTeam} are currently scoring at ${runRate} runs per over (${match.runs}/${match.wickets} after ${match.overNum}.${match.ballInOver} overs).`;
    }
    if (q.includes("last") || q.includes("recent")) {
        return lastBall
            ? `Last ball (#${lastBall.seq}, ${lastBall.over}.${lastBall.ballInOver}): ${lastBall.commentary} Score is ${lastBall.scoreText}.`
            : "The match is just getting underway — waiting for the first delivery.";
    }
    return `${match.battingTeam} are ${match.runs}/${match.wickets} after ${match.overNum}.${match.ballInOver} overs (CRR ${runRate})${
        match.target ? `, chasing ${match.target}` : ""
    }.${lastBall ? ` Most recent ball: ${lastBall.commentary}` : ""}`;
}
