"use client";

import { useState, useTransition } from "react";
import { setAvailability } from "@/app/actions";

type S = "yes" | "maybe" | "no" | "";
const NEXT: Record<S, Exclude<S, "">> = { "": "yes", yes: "maybe", maybe: "no", no: "yes" };
const LOOK: Record<S, { text: string; cls: string; word: string }> = {
  yes: { text: "Y", cls: "bg-court text-white", word: "yes" },
  maybe: { text: "M", cls: "bg-ball text-ink", word: "maybe" },
  no: { text: "N", cls: "bg-alert text-white", word: "no" },
  "": { text: "–", cls: "bg-white text-soft border border-rule", word: "no reply" },
};

/** One player's answer for one match. Captains tap to cycle yes → maybe → no. */
export function AvailabilityCell({ entryId, teamId, week, value, editable = true }: { entryId: string; teamId: string; week: number; value: S; editable?: boolean }) {
  const [v, setV] = useState<S>(value);
  const [pending, start] = useTransition();
  const look = LOOK[v];
  const cls = `mx-auto flex h-7 w-full max-w-8 items-center justify-center rounded text-xs font-bold ${look.cls}`;
  if (!editable) return <span className={cls} title={look.word}>{look.text}</span>;
  return (
    <button
      type="button" disabled={pending} className={`${cls} disabled:opacity-60`}
      aria-label={`Week ${week}: ${look.word}. Tap to change.`} title={`${look.word} (tap to change)`}
      onClick={() => {
        const before = v; const next = NEXT[v];
        setV(next);
        start(async () => { try { await setAvailability(entryId, teamId, week, next); } catch { setV(before); } });
      }}
    >
      {look.text}
    </button>
  );
}
