import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import bcrypt from "bcryptjs";
import { config } from "./config.js";
import type { BallRecord, ChatRecord, LeaderboardEntry, MatchRecord, PublicUser } from "./types.js";

const dbDir = path.dirname(path.resolve(config.dbPath));
fs.mkdirSync(dbDir, { recursive: true });

export const db = new Database(config.dbPath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

export function initDb(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS matches (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      team_a TEXT NOT NULL,
      team_b TEXT NOT NULL,
      batting_team TEXT NOT NULL,
      bowling_team TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'live',
      innings INTEGER NOT NULL DEFAULT 1,
      runs INTEGER NOT NULL DEFAULT 0,
      wickets INTEGER NOT NULL DEFAULT 0,
      over_num INTEGER NOT NULL DEFAULT 0,
      ball_in_over INTEGER NOT NULL DEFAULT 0,
      target INTEGER,
      last_seq INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS balls (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      match_id TEXT NOT NULL,
      seq INTEGER NOT NULL,
      innings INTEGER NOT NULL,
      over_num INTEGER NOT NULL,
      ball_in_over INTEGER NOT NULL,
      runs INTEGER NOT NULL,
      extras INTEGER NOT NULL DEFAULT 0,
      extra_type TEXT,
      is_wicket INTEGER NOT NULL DEFAULT 0,
      wicket_type TEXT,
      batter TEXT NOT NULL,
      bowler TEXT NOT NULL,
      score_text TEXT NOT NULL,
      commentary TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(match_id, seq)
    );

    CREATE INDEX IF NOT EXISTS idx_balls_match_seq ON balls(match_id, seq);

    CREATE TABLE IF NOT EXISTS predictions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      match_id TEXT NOT NULL,
      user_id INTEGER NOT NULL,
      innings INTEGER NOT NULL,
      over_num INTEGER NOT NULL,
      bucket TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      points_awarded INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(match_id, user_id, innings, over_num),
      FOREIGN KEY(user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      match_id TEXT NOT NULL,
      user_id INTEGER NOT NULL,
      user_name TEXT NOT NULL,
      text TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY(user_id) REFERENCES users(id)
    );

    CREATE INDEX IF NOT EXISTS idx_chat_match_id ON chat_messages(match_id, id);
  `);

  // Seed default admin account
  const existingAdmin = db
    .prepare("SELECT id FROM users WHERE email = ?")
    .get(config.adminEmail.toLowerCase());
  if (!existingAdmin) {
    const hash = bcrypt.hashSync(config.adminPassword, 10);
    db.prepare(
      "INSERT INTO users (email, password_hash, name, role) VALUES (?, ?, ?, 'admin')"
    ).run(config.adminEmail.toLowerCase(), hash, "Match Admin");
  }

  // Seed always-live demo match
  const existingDemo = db.prepare("SELECT id FROM matches WHERE id = 'demo'").get();
  if (!existingDemo) {
    db.prepare(`
      INSERT INTO matches (id, title, team_a, team_b, batting_team, bowling_team, status)
      VALUES ('demo', 'India vs Australia — Live T20', 'IND', 'AUS', 'IND', 'AUS', 'live')
    `).run();
  }
}

export function mapUser(row: any): PublicUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    createdAt: row.created_at,
  };
}

export function mapMatch(row: any): MatchRecord {
  return {
    id: row.id,
    title: row.title,
    teamA: row.team_a,
    teamB: row.team_b,
    battingTeam: row.batting_team,
    bowlingTeam: row.bowling_team,
    status: row.status,
    innings: row.innings,
    runs: row.runs,
    wickets: row.wickets,
    overNum: row.over_num,
    ballInOver: row.ball_in_over,
    target: row.target ?? null,
    lastSeq: row.last_seq,
    updatedAt: row.updated_at,
  };
}

export function mapBall(row: any): BallRecord {
  return {
    seq: row.seq,
    matchId: row.match_id,
    innings: row.innings,
    over: row.over_num,
    ballInOver: row.ball_in_over,
    runs: row.runs,
    extras: row.extras,
    extraType: row.extra_type ?? null,
    isWicket: Boolean(row.is_wicket),
    wicketType: row.wicket_type ?? null,
    batter: row.batter,
    bowler: row.bowler,
    scoreText: row.score_text,
    commentary: row.commentary,
    createdAt: row.created_at,
  };
}

export function getMatchById(matchId: string): MatchRecord | null {
  const row = db.prepare("SELECT * FROM matches WHERE id = ?").get(matchId);
  return row ? mapMatch(row) : null;
}

export function listMatches(): MatchRecord[] {
  const rows = db.prepare("SELECT * FROM matches ORDER BY id = 'demo' DESC, updated_at DESC").all();
  return rows.map(mapMatch);
}

export function getBallsSince(matchId: string, since: number, limit = 500): BallRecord[] {
  const rows = db
    .prepare(
      "SELECT * FROM balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC LIMIT ?"
    )
    .all(matchId, since, limit);
  return rows.map(mapBall);
}

export function getRecentBalls(matchId: string, limit = 18): BallRecord[] {
  const rows = db
    .prepare(
      "SELECT * FROM balls WHERE match_id = ? ORDER BY seq DESC LIMIT ?"
    )
    .all(matchId, limit);
  return rows.reverse().map(mapBall);
}

export function getRecentChat(matchId: string, limit = 50): ChatRecord[] {
  const rows = db
    .prepare(
      "SELECT id, match_id, user_id, user_name, text, created_at FROM chat_messages WHERE match_id = ? ORDER BY id DESC LIMIT ?"
    )
    .all(matchId, limit) as any[];
  return rows.reverse().map((r) => ({
    id: r.id,
    matchId: r.match_id,
    userId: r.user_id,
    userName: r.user_name,
    text: r.text,
    createdAt: r.created_at,
  }));
}

export function getLeaderboard(matchId: string, limit = 25): LeaderboardEntry[] {
  const rows = db
    .prepare(`
      SELECT
        u.id AS user_id,
        u.name AS name,
        COALESCE(SUM(p.points_awarded), 0) AS points,
        COALESCE(SUM(CASE WHEN p.status = 'won' THEN 1 ELSE 0 END), 0) AS correct,
        COUNT(p.id) AS total
      FROM predictions p
      JOIN users u ON u.id = p.user_id
      WHERE p.match_id = ?
      GROUP BY u.id
      ORDER BY points DESC, correct DESC, u.id ASC
      LIMIT ?
    `)
    .all(matchId, limit) as any[];

  return rows.map((r, idx) => ({
    rank: idx + 1,
    userId: r.user_id,
    name: r.name,
    points: r.points,
    correct: r.correct,
    total: r.total,
  }));
}
