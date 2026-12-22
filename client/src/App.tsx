import { useState } from "react";
import { MessageSquare, Radio, Sparkles, Trophy, User } from "lucide-react";
import { AskMatchPanel } from "./components/AskMatchPanel";
import { AuthModal } from "./components/AuthModal";
import { BallFeed } from "./components/BallFeed";
import { ChatPanel } from "./components/ChatPanel";
import { PredictionsPanel } from "./components/PredictionsPanel";
import { Scoreboard } from "./components/Scoreboard";
import { useMatchSocket } from "./hooks/useMatchSocket";
import type { PublicUser } from "./types";

type Tab = "feed" | "predict" | "chat" | "ask";

export default function App() {
  const [tab, setTab] = useState<Tab>("feed");
  const [simulateOffline, setSimulateOffline] = useState(false);
  const [showAuth, setShowAuth] = useState(false);

  const [token, setToken] = useState<string | null>(() => localStorage.getItem("kb_token"));
  const [user, setUser] = useState<PublicUser | null>(() => {
    const raw = localStorage.getItem("kb_user");
    return raw ? JSON.parse(raw) : null;
  });

  const { match, balls, chat, leaderboard, status, caughtUpNotice } = useMatchSocket(
    "demo",
    simulateOffline
  );

  const handleAuth = (newToken: string, newUser: PublicUser) => {
    localStorage.setItem("kb_token", newToken);
    localStorage.setItem("kb_user", JSON.stringify(newUser));
    setToken(newToken);
    setUser(newUser);
  };

  const handleLogout = () => {
    localStorage.removeItem("kb_token");
    localStorage.removeItem("kb_user");
    setToken(null);
    setUser(null);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex justify-center">
      <div className="w-full max-w-md min-h-screen flex flex-col border-x border-slate-900 bg-slate-950">
        {/* Top App Bar */}
        <header className="flex items-center justify-between px-4 py-2.5 bg-slate-950 border-b border-slate-900">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
            <span className="font-extrabold tracking-tight text-white">Krikbuzz Live</span>
          </div>
          {user ? (
            <button
              onClick={handleLogout}
              className="text-xs text-slate-400 hover:text-white"
              title="Click to log out"
            >
              {user.name} · Sign out
            </button>
          ) : (
            <button
              onClick={() => setShowAuth(true)}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              <User className="w-3.5 h-3.5" /> Sign In
            </button>
          )}
        </header>

        {/* Sticky Live Scoreboard */}
        <Scoreboard
          match={match}
          recentBalls={balls}
          status={status}
          simulateOffline={simulateOffline}
          onToggleOffline={() => setSimulateOffline((v) => !v)}
          caughtUpNotice={caughtUpNotice}
        />

        {/* Navigation Tabs */}
        <nav className="grid grid-cols-4 border-b border-slate-800 bg-slate-900/70">
          {(
            [
              { id: "feed", label: "Feed", icon: Radio },
              { id: "predict", label: "Predict", icon: Trophy },
              { id: "chat", label: "Chat", icon: MessageSquare },
              { id: "ask", label: "Ask AI", icon: Sparkles },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`flex flex-col items-center gap-1 py-2.5 text-[11px] font-semibold border-b-2 transition ${
                tab === id
                  ? "border-emerald-400 text-emerald-300"
                  : "border-transparent text-slate-400 hover:text-slate-200"
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </nav>

        {/* Active Panel */}
        <main className="flex-1 overflow-y-auto">
          {tab === "feed" && <BallFeed balls={balls} />}
          {tab === "predict" && (
            <PredictionsPanel
              match={match}
              leaderboard={leaderboard}
              token={token}
              onRequireAuth={() => setShowAuth(true)}
            />
          )}
          {tab === "chat" && (
            <ChatPanel
              matchId="demo"
              messages={chat}
              token={token}
              onRequireAuth={() => setShowAuth(true)}
            />
          )}
          {tab === "ask" && <AskMatchPanel matchId="demo" token={token} />}
        </main>
      </div>

      {showAuth && <AuthModal onClose={() => setShowAuth(false)} onAuth={handleAuth} />}
    </div>
  );
}
