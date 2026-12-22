import type {
  BallRecord,
  ChatRecord,
  LeaderboardEntry,
  MatchRecord,
  PredictionBucket,
  PublicUser,
} from "./types";

async function request<T>(path: string, opts: RequestInit = {}, token?: string | null): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(opts.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const resp = await fetch(path, { ...opts, headers });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data.error || `Request failed (${resp.status})`);
  }
  return data as T;
}

export const api = {
  signup: (email: string, password: string, name: string) =>
    request<{ token: string; user: PublicUser }>("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify({ email, password, name }),
    }),

  login: (email: string, password: string) =>
    request<{ token: string; user: PublicUser }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),

  getMatches: () => request<{ matches: MatchRecord[] }>("/api/matches"),

  getBalls: (matchId: string, since = 0) =>
    request<{ balls: BallRecord[] }>(`/api/matches/${matchId}/balls?since=${since}`),

  getLeaderboard: (matchId: string) =>
    request<{ leaderboard: LeaderboardEntry[] }>(`/api/matches/${matchId}/leaderboard`),

  submitPrediction: (
    matchId: string,
    payload: { innings: number; over: number; bucket: PredictionBucket },
    token: string
  ) =>
    request(`/api/matches/${matchId}/predictions`, {
      method: "POST",
      body: JSON.stringify(payload),
    }, token),

  getChat: (matchId: string) =>
    request<{ messages: ChatRecord[] }>(`/api/matches/${matchId}/chat`),

  sendChat: (matchId: string, text: string, token: string) =>
    request<{ message: ChatRecord }>(
      `/api/matches/${matchId}/chat`,
      { method: "POST", body: JSON.stringify({ text }) },
      token
    ),

  askMatch: (matchId: string, question: string, token?: string | null) =>
    request<{ answer: string }>(
      `/api/matches/${matchId}/ask`,
      { method: "POST", body: JSON.stringify({ question }) },
      token
    ),
};
