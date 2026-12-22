import type { BallRecord } from "../types";

export function BallFeed({ balls }: { balls: BallRecord[] }) {
  if (balls.length === 0) {
    return (
      <div className="p-8 text-center text-sm text-slate-400">
        Connecting to live ball stream...
      </div>
    );
  }

  return (
    <div className="divide-y divide-slate-800/80">
      {balls.map((ball) => {
        const badgeColor = ball.isWicket
          ? "bg-rose-500 text-white"
          : ball.runs === 6
          ? "bg-amber-400 text-slate-950"
          : ball.runs === 4
          ? "bg-sky-400 text-slate-950"
          : ball.extraType
          ? "bg-purple-500 text-white"
          : "bg-slate-800 text-slate-200";

        const badgeLabel = ball.isWicket
          ? "W"
          : ball.extraType
          ? `${ball.extraType}+${ball.runs}`
          : String(ball.runs);

        return (
          <div key={ball.seq} className="flex gap-3 px-4 py-3 hover:bg-slate-900/60">
            <div className="flex flex-col items-center shrink-0 w-11">
              <span className="text-xs font-mono text-slate-400">
                {ball.over}.{ball.ballInOver}
              </span>
              <span
                className={`mt-1 inline-flex h-7 min-w-[28px] px-1.5 items-center justify-center rounded-full text-xs font-bold ${badgeColor}`}
              >
                {badgeLabel}
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                <span className="truncate font-medium text-slate-300">
                  {ball.bowler} to {ball.batter}
                </span>
                <span className="shrink-0 font-mono text-[11px] text-slate-500">
                  #{ball.seq}
                </span>
              </div>
              <p className="mt-1 text-sm text-slate-100 leading-snug">{ball.commentary}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
