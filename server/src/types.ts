export type UserRole = "user" | "admin";
export type PredictionBucket = "0-5" | "6-10" | "11+";

export interface PublicUser {
  id: number;
  email: string;
  name: string;
  role: UserRole;
  createdAt: string;
}

export interface MatchRecord {
  id: string;
  title: string;
  teamA: string;
  teamB: string;
  battingTeam: string;
  bowlingTeam: string;
  status: string;
  innings: number;
  runs: number;
  wickets: number;
  overNum: number;
  ballInOver: number;
  target: number | null;
  lastSeq: number;
  updatedAt: string;
}

export interface BallRecord {
  seq: number;
  matchId: string;
  innings: number;
  over: number;
  ballInOver: number;
  runs: number;
  extras: number;
  extraType: "WD" | "NB" | null;
  isWicket: boolean;
  wicketType: string | null;
  batter: string;
  bowler: string;
  scoreText: string;
  commentary: string;
  createdAt: string;
}

export interface ChatRecord {
  id: number;
  matchId: string;
  userId: number;
  userName: string;
  text: string;
  createdAt: string;
}

export interface LeaderboardEntry {
  rank: number;
  userId: number;
  name: string;
  points: number;
  correct: number;
  total: number;
}
