import { useState, type FormEvent } from "react";
import { Send } from "lucide-react";
import { api } from "../api";
import type { ChatRecord } from "../types";

interface Props {
  matchId: string;
  messages: ChatRecord[];
  token: string | null;
  onRequireAuth: () => void;
}

export function ChatPanel({ matchId, messages, token, onRequireAuth }: Props) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) {
      onRequireAuth();
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) return;
    setSending(true);
    setError(null);
    try {
      await api.sendChat(matchId, trimmed, token);
      setText("");
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-235px)]">
      <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
        {messages.length === 0 ? (
          <p className="text-center text-xs text-slate-400 pt-8">
            Be the first fan to cheer in live chat!
          </p>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className="rounded-xl bg-slate-900 border border-slate-800/80 px-3 py-2"
            >
              <div className="text-[11px] font-semibold text-emerald-400">{m.userName}</div>
              <div className="text-sm text-slate-100 mt-0.5 break-words">{m.text}</div>
            </div>
          ))
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="border-t border-slate-800 bg-slate-900 p-3 space-y-2"
      >
        {error && <div className="text-xs text-rose-400">{error}</div>}
        <div className="flex gap-2">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={token ? "Drop a message (AI moderated)..." : "Sign in to join fan chat..."}
            className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending}
            className="inline-flex items-center justify-center rounded-xl bg-emerald-500 px-3.5 text-slate-950 font-semibold hover:bg-emerald-400 disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </form>
    </div>
  );
}
