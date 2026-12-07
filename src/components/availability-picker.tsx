"use client";

import { useState, useTransition } from "react";
import { setMyAvailability } from "@/app/actions";

type V = "yes" | "maybe" | "no";
const OPTIONS: { v: V; label: string; on: string }[] = [
  { v: "yes", label: "Yes", on: "bg-court text-white border-court" },
  { v: "maybe", label: "Maybe", on: "bg-ball text-ink border-ball" },
  { v: "no", label: "No", on: "bg-alert text-white border-alert" },
];

/** Big Yes / Maybe / No buttons a player taps to answer for one match */
export function AvailabilityPicker({ entryId, week, value, label }: { entryId: string; week: number; value: V | ""; label: string }) {
  const [current, setCurrent] = useState<V | "">(value);
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  return (
    <div>
      <div role="radiogroup" aria-label={label} className="grid grid-cols-3 gap-2">
        {OPTIONS.map((o) => {
          const on = current === o.v;
          return (
            <button
              key={o.v} type="button" role="radio" aria-checked={on} disabled={pending}
              className={`rounded-lg border-2 px-2 py-2.5 text-base font-semibold transition ${on ? o.on : "border-rule bg-white text-ink"} disabled:opacity-70`}
              onClick={() => {
                const before = current;
                setCurrent(o.v); setFailed(false);
                start(async () => {
                  try { await setMyAvailability(entryId, week, o.v); } catch { setCurrent(before); setFailed(true); }
                });
              }}
            >
              {o.label}
            </button>
          );
        })}
      </div>
      {failed && <p className="mt-1 text-xs text-red-700">Didn&apos;t save. Check your connection and tap again.</p>}
    </div>
  );
}
