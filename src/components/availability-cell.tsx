"use client";

import { useTransition } from "react";
import { setAvailability } from "@/app/actions";

const STYLE: Record<string, string> = { yes: "bg-court-light text-court", no: "bg-panel text-soft", maybe: "bg-ball-light text-ink", "": "bg-white text-soft" };

export function AvailabilityCell({ entryId, teamId, week, value }: { entryId: string; teamId: string; week: number; value: string }) {
  const [pending, start] = useTransition();
  return (
    <select
      aria-label={`Week ${week} availability`}
      disabled={pending}
      defaultValue={value}
      className={`rounded px-1 py-0.5 text-xs font-semibold ${STYLE[value] ?? ""}`}
      onChange={(e) => {
        const v = e.target.value as "yes" | "no" | "maybe";
        e.target.className = `rounded px-1 py-0.5 text-xs font-semibold ${STYLE[v]}`;
        start(() => setAvailability(entryId, teamId, week, v));
      }}
    >
      <option value="" disabled>–</option>
      <option value="yes">In</option>
      <option value="maybe">Maybe</option>
      <option value="no">Out</option>
    </select>
  );
}
