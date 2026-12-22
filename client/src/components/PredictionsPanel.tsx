import { useState } from "react";
import { Trophy } from "lucide-react";
import { api } from "../api";
import type { LeaderboardEntry, MatchRecord, PredictionBucket } from "../types";

interface Props {
  match: MatchRecord | null;
  leaderboard: LeaderboardEntry[];
  token: string | null;
  onRequireAuth: () => void;
}

const BUCKETS: PredictionBucket[] = ["0-5", "6-10", "11+"];

export function PredictionsPanel({ match, leaderboard, token, onRequireAuth }: Props) {
  const [selected, setSelected] = useState<PredictionBucket | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const targetOver = match ? match.overNum + (match.ballInOver > 0 ? 1 : 0) : 0;
  const innings = match?.innings ?? 1;

  const handlePredict = async (bucket: PredictionBucket) => {
    if (!token) {
      onRequireAuth();
      return;
    }
    if (!match) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await api.submitPrediction(match.id, { innings, over: targetOver, bucket }, token);
      setSelected(bucket);
      setFeedback(`Locked in ${bucket} runs for Innings ${innings}, Over ${targetOver + 1}!`);
    } catch (err: any) {
      setFeedback(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="p-4 space-y-5">
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
        <div className="text-xs uppercase tracking-wider text-emerald-400 font-semibold">
          Next Over Prediction
        </div>
        <h3 className="mt-1 text-base font-bold text-white">
          How many runs in Innings {innings}, Over {targetOver + 1}?
        </h3>
        <p className="mt-0.5 text-xs text-slate-400">
          Win +10 points when the 6th legal ball of the over completes.
        </p>

        <div className="mt-3 grid grid-cols-3 gap-2">
          {BUCKETS.map((b) => (
            <button
              key={b}
              disabled={submitting}
              onClick={() => handlePredict(b)}
              className={`rounded-xl border py-3 text-sm font-bold transition ${
                selected === b
                  ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                  : "border-slate-700 bg-slate-800/80 text-slate-200 hover:border-emerald-500/50"
              }`}
            >
              {b} runs
            </button>
          ))}
        </div>

        {feedback && (
          <div className="mt-3 text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-3 py-2">
            {feedback}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
        <div className="flex items-center gap-2 mb-3">
          <Trophy className="w-4 h-4 text-amber-400" />
          <h3 className="text-sm font-bold text-white">Match Leaderboard</h3>
        </div>

        {leaderboard.length === 0 ? (
          <p className="text-xs text-slate-400">
            No scored predictions yet. Place a call on the next over to top the board!
          </p>
        ) : (
          <div className="divide-y divide-slate-800">
            {leaderboard.map((entry) => (
              <div
                key={entry.userId}
                className="flex items-center justify-between py-2 text-sm"
              >
                <div className="flex items-center gap-2.5">
                  <span className="w-5 text-xs font-bold text-slate-400">#{entry.rank}</span>
                  <span className="font-medium text-slate-100">{entry.name}</span>
                </div>
                <div className="text-right">
                  <span className="font-bold text-emerald-400">{entry.points} pts</span>
                  <span className="ml-2 text-xs text-slate-500">
                    ({entry.correct}/{entry.total})
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
