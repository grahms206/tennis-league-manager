"use client";

import { useRef } from "react";

/** League and season switcher: changes as soon as you pick (the Go button is only there without JavaScript) */
export function SeasonPicker({ action, value, options }: {
  action: (form: FormData) => void | Promise<void>;
  value: string;
  options: { id: string; label: string }[];
}) {
  const form = useRef<HTMLFormElement>(null);
  return (
    <form ref={form} action={action} className="flex w-full items-center sm:w-auto">
      <select
        name="season" defaultValue={value} aria-label="League and season"
        onChange={() => form.current?.requestSubmit()}
        className="w-full truncate rounded-lg border border-white/20 bg-white/5 py-1.5 pr-7 pl-2.5 text-sm text-white hover:border-white/40 sm:w-auto"
      >
        {options.map((o) => <option key={o.id} value={o.id} className="text-ink">{o.label}</option>)}
      </select>
      <noscript><button className="ml-1 rounded bg-white/15 px-2 py-1 text-xs">Go</button></noscript>
    </form>
  );
}
