import { useState, type FormEvent } from "react";
import { Sparkles } from "lucide-react";
import { api } from "../api";

interface Props {
  matchId: string;
  token: string | null;
}

const SUGGESTIONS = [
  "What is the current run rate?",
  "Summarize the last few balls",
  "Who is batting and bowling right now?",
];

export function AskMatchPanel({ matchId, token }: Props) {
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [qaList, setQaList] = useState<Array<{ q: string; a: string }>>([]);

  const ask = async (qText: string) => {
    const trimmed = qText.trim();
    if (!trimmed) return;
    setLoading(true);
    setQuestion("");
    try {
      const res = await api.askMatch(matchId, trimmed, token);
      setQaList((prev) => [{ q: trimmed, a: res.answer }, ...prev]);
    } catch (err: any) {
      setQaList((prev) => [{ q: trimmed, a: `Error: ${err.message}` }, ...prev]);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    ask(question);
  };

  return (
    <div className="p-4 space-y-4">
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300 uppercase tracking-wider">
          <Sparkles className="w-3.5 h-3.5" />
          Ask the Match AI
        </div>
        <form onSubmit={handleSubmit} className="mt-2.5 flex gap-2">
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask anything about the live match..."
            className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading}
            className="rounded-xl bg-amber-400 px-3.5 text-sm font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
          >
            {loading ? "..." : "Ask"}
          </button>
        </form>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              disabled={loading}
              onClick={() => ask(s)}
              className="rounded-full border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] text-slate-300 hover:border-amber-400/50"
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        {qaList.map((item, idx) => (
          <div key={idx} className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5">
            <div className="text-xs font-semibold text-amber-300">Q: {item.q}</div>
            <p className="mt-1.5 text-sm text-slate-100 leading-relaxed">{item.a}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
