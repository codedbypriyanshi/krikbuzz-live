import { config } from "./config.js";
import { db, getLeaderboard, getMatchById } from "./db.js";
import { generateCommentary } from "./llm.js";
import type { BallRecord, PredictionBucket } from "./types.js";
import { wsHub } from "./wsHub.js";

const MAX_OVERS_PER_INNINGS = 5; // Loops quickly for live hackathon demos
const MAX_WICKETS = 10;

const TEAM_BATTERS: Record<string, string[]> = {
  IND: ["R. Sharma", "V. Kohli", "S. Yadav", "R. Pant", "H. Pandya", "R. Jadeja", "A. Patel"],
  AUS: ["T. Head", "M. Marsh", "G. Maxwell", "T. David", "M. Stoinis", "J. Inglis", "P. Cummins"],
};

const TEAM_BOWLERS: Record<string, string[]> = {
  IND: ["J. Bumrah", "A. Singh", "K. Yadav", "M. Siraj", "H. Pandya"],
  AUS: ["M. Starc", "P. Cummins", "J. Hazlewood", "A. Zampa", "M. Stoinis"],
};

const WICKET_TYPES = ["bowled", "caught at deep mid-wicket", "lbw", "caught behind", "run out"];

interface Outcome {
  runs: number;
  extras: number;
  extraType: "WD" | "NB" | null;
  isWicket: boolean;
  wicketType: string | null;
}

function pickRandomOutcome(): Outcome {
  const r = Math.random();
  if (r < 0.28) return { runs: 0, extras: 0, extraType: null, isWicket: false, wicketType: null };
  if (r < 0.56) return { runs: 1, extras: 0, extraType: null, isWicket: false, wicketType: null };
  if (r < 0.68) return { runs: 2, extras: 0, extraType: null, isWicket: false, wicketType: null };
  if (r < 0.80) return { runs: 4, extras: 0, extraType: null, isWicket: false, wicketType: null };
  if (r < 0.89) return { runs: 6, extras: 0, extraType: null, isWicket: false, wicketType: null };
  if (r < 0.94) {
    return {
      runs: 0,
      extras: 0,
      extraType: null,
      isWicket: true,
      wicketType: WICKET_TYPES[Math.floor(Math.random() * WICKET_TYPES.length)],
    };
  }
  if (r < 0.97) return { runs: 0, extras: 1, extraType: "WD", isWicket: false, wicketType: null };
  return { runs: 1, extras: 1, extraType: "NB", isWicket: false, wicketType: null };
}

function getBucketForRuns(totalRuns: number): PredictionBucket {
  if (totalRuns <= 5) return "0-5";
  if (totalRuns <= 10) return "6-10";
  return "11+";
}

function scoreCompletedOver(matchId: string, innings: number, overNum: number): void {
  const sumRow = db
    .prepare(
      "SELECT COALESCE(SUM(runs + extras), 0) AS total FROM balls WHERE match_id = ? AND innings = ? AND over_num = ?"
    )
    .get(matchId, innings, overNum) as { total: number };

  const totalRuns = sumRow?.total ?? 0;
  const winningBucket = getBucketForRuns(totalRuns);

  const pending = db
    .prepare(
      "SELECT id, bucket FROM predictions WHERE match_id = ? AND innings = ? AND over_num = ? AND status = 'pending'"
    )
    .all(matchId, innings, overNum) as Array<{ id: number; bucket: string }>;

  if (pending.length > 0) {
    const updateStmt = db.prepare(
      "UPDATE predictions SET status = ?, points_awarded = ? WHERE id = ?"
    );
    const tx = db.transaction(() => {
      for (const pred of pending) {
        const won = pred.bucket === winningBucket;
        updateStmt.run(won ? "won" : "lost", won ? 10 : 0, pred.id);
      }
    });
    tx();

    wsHub.broadcastPredictionResult(matchId, {
      innings,
      over: overNum,
      totalRuns,
      winningBucket,
    });
    wsHub.broadcastLeaderboard(matchId, getLeaderboard(matchId));
  }
}

export async function simulateBall(matchId = "demo"): Promise<BallRecord> {
  const match = getMatchById(matchId);
  if (!match) {
    throw new Error(`Match not found: ${matchId}`);
  }

  let { innings, runs, wickets, overNum, ballInOver, target, battingTeam, bowlingTeam } = match;

  // Check if previous innings/match finished and needs rollover or infinite loop reset
  const inningsFinished = overNum >= MAX_OVERS_PER_INNINGS || wickets >= MAX_WICKETS;
  const targetChased = innings === 2 && target !== null && runs >= target;

  if (inningsFinished || targetChased) {
    if (innings === 1) {
      // Switch to 2nd innings
      target = runs + 1;
      innings = 2;
      runs = 0;
      wickets = 0;
      overNum = 0;
      ballInOver = 0;
      const prevBatting = battingTeam;
      battingTeam = bowlingTeam;
      bowlingTeam = prevBatting;
    } else {
      // Match complete — loop forever while keeping seq strictly increasing!
      innings = 1;
      runs = 0;
      wickets = 0;
      overNum = 0;
      ballInOver = 0;
      target = null;
      battingTeam = match.teamA;
      bowlingTeam = match.teamB;
    }
  }

  const outcome = pickRandomOutcome();
  const isLegalDelivery = outcome.extraType === null;

  const currentOver = overNum;
  const nextBallInOver = isLegalDelivery ? ballInOver + 1 : ballInOver;
  const completedOver = isLegalDelivery && nextBallInOver === 6;

  runs += outcome.runs + outcome.extras;
  if (outcome.isWicket) wickets += 1;

  const batters = TEAM_BATTERS[battingTeam] ?? ["Batter 1", "Batter 2"];
  const bowlers = TEAM_BOWLERS[bowlingTeam] ?? ["Bowler 1", "Bowler 2"];
  const batter = batters[Math.min(wickets, batters.length - 1)];
  const bowler = bowlers[currentOver % bowlers.length];

  const displayOver = completedOver ? currentOver + 1 : currentOver;
  const displayBall = completedOver ? 0 : nextBallInOver;
  const scoreText = `${battingTeam} ${runs}/${wickets} (${displayOver}.${displayBall})`;

  // Generate commentary (non-blocking 1.1s timeout with fallback)
  const commentary = await generateCommentary(
    {
      ...outcome,
      batter,
      bowler,
      over: currentOver,
      ballInOver: isLegalDelivery ? nextBallInOver : Math.max(ballInOver, 1),
      scoreText,
    },
    {
      ...match,
      innings,
      runs,
      wickets,
      overNum: displayOver,
      ballInOver: displayBall,
      target,
      battingTeam,
      bowlingTeam,
    }
  );

  // Atomically increment seq, persist ball, and update match state
  const createdAt = new Date().toISOString();
  let insertedSeq = 0;

  const tx = db.transaction(() => {
    const seqRow = db
      .prepare("SELECT COALESCE(MAX(seq), 0) AS max_seq FROM balls WHERE match_id = ?")
      .get(matchId) as { max_seq: number };
    insertedSeq = seqRow.max_seq + 1;

    db.prepare(`
      INSERT INTO balls (
        match_id, seq, innings, over_num, ball_in_over, runs, extras, extra_type,
        is_wicket, wicket_type, batter, bowler, score_text, commentary, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      matchId,
      insertedSeq,
      innings,
      currentOver,
      isLegalDelivery ? nextBallInOver : Math.max(ballInOver, 1),
      outcome.runs,
      outcome.extras,
      outcome.extraType,
      outcome.isWicket ? 1 : 0,
      outcome.wicketType,
      batter,
      bowler,
      scoreText,
      commentary,
      createdAt
    );

    db.prepare(`
      UPDATE matches
      SET innings = ?, runs = ?, wickets = ?, over_num = ?, ball_in_over = ?,
          target = ?, batting_team = ?, bowling_team = ?, last_seq = ?, updated_at = ?
      WHERE id = ?
    `).run(
      innings,
      runs,
      wickets,
      displayOver,
      displayBall,
      target,
      battingTeam,
      bowlingTeam,
      insertedSeq,
      createdAt,
      matchId
    );
  });
  tx();

  const ballRecord: BallRecord = {
    seq: insertedSeq,
    matchId,
    innings,
    over: currentOver,
    ballInOver: isLegalDelivery ? nextBallInOver : Math.max(ballInOver, 1),
    runs: outcome.runs,
    extras: outcome.extras,
    extraType: outcome.extraType,
    isWicket: outcome.isWicket,
    wicketType: outcome.wicketType,
    batter,
    bowler,
    scoreText,
    commentary,
    createdAt,
  };

  wsHub.broadcastBall(ballRecord);

  if (completedOver) {
    scoreCompletedOver(matchId, innings, currentOver);
  }

  return ballRecord;
}

let simulatorRunning = false;
let simulatorTimer: NodeJS.Timeout | null = null;

export function startDemoSimulator(): void {
  if (simulatorRunning) return;
  simulatorRunning = true;

  const tick = async () => {
    try {
      await simulateBall("demo");
    } catch (err) {
      console.error("[simulator] tick error:", err);
    } finally {
      if (simulatorRunning) {
        simulatorTimer = setTimeout(tick, config.ballIntervalMs);
      }
    }
  };

  // Emit first ball promptly on boot, then loop forever
  simulatorTimer = setTimeout(tick, 500);
}

export function stopDemoSimulator(): void {
  simulatorRunning = false;
  if (simulatorTimer) clearTimeout(simulatorTimer);
}
