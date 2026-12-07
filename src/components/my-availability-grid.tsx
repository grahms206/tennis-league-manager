"use client";

import { useState, useTransition } from "react";
import { setMyAvailability } from "@/app/actions";
import { MatchHeader } from "./match-header";

type V = "yes" | "maybe" | "no";
export type GridMatch = { week: number; date: string; time: string; opponent: string; home: boolean };

const ROWS: { v: V; label: string; dot: string }[] = [
  { v: "yes", label: "Yes", dot: "bg-court border-court" },
  { v: "maybe", label: "Maybe", dot: "bg-ball border-ink/40" },
  { v: "no", label: "No", dot: "bg-alert border-alert" },
];

/** One row per answer, one column per match: tap the dot in a column to answer for that match */
export function MyAvailabilityGrid({ entryId, matches, initial }: { entryId: string; matches: GridMatch[]; initial: Record<number, V> }) {
  const [answers, setAnswers] = useState<Record<number, V>>(initial);
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);

  const choose = (week: number, v: V) => {
    const before = answers[week];
    setAnswers((a) => ({ ...a, [week]: v })); setFailed(false);
    start(async () => {
      try { await setMyAvailability(entryId, week, v); }
      catch { setAnswers((a) => { const n = { ...a }; if (before) n[week] = before; else delete n[week]; return n; }); setFailed(true); }
    });
  };
  const unanswered = matches.filter((m) => !answers[m.week]).length;

  return (
    <div>
      <table className="w-full table-fixed border-collapse">
        <colgroup><col className="w-14" />{matches.map((m) => <col key={m.week} />)}<col className="w-10" /></colgroup>
        <thead>
          <tr>
            <th />
            {matches.map((m) => <MatchHeader key={m.week} date={m.date} time={m.time} opponent={m.opponent} home={m.home} />)}
            <th scope="col" className="pb-1 align-bottom text-[10px] font-semibold">Total</th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map((r) => (
            <tr key={r.v} className="border-t border-rule">
              <th scope="row" className="py-1.5 pr-1 text-left text-sm font-semibold">{r.label}</th>
              {matches.map((m) => {
                const on = answers[m.week] === r.v;
                return (
                  <td key={m.week} className="p-0 text-center">
                    <button
                      type="button" disabled={pending} onClick={() => choose(m.week, r.v)}
                      aria-pressed={on} aria-label={`${m.date} ${m.time} ${m.home ? "v" : "@"} ${m.opponent}: ${r.label}`}
                      className="mx-auto flex h-9 w-full items-center justify-center"
                    >
                      <span className={`block h-5 w-5 rounded-full border-2 ${on ? r.dot : "border-rule bg-white"}`} />
                    </button>
                  </td>
                );
              })}
              <td className="text-center text-sm font-bold tabular-nums">{matches.filter((m) => answers[m.week] === r.v).length}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-sm text-soft">
        {unanswered ? `${unanswered} of ${matches.length} matches not answered yet.` : `All ${matches.length} matches answered.`} Tap a dot to answer; it saves right away.
      </p>
      {failed && <p className="mt-1 text-sm text-alert">That didn&apos;t save. Check your connection and tap again.</p>}
    </div>
  );
}
