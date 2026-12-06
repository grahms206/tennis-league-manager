/** Small bar chart: share of courts won on each court number, with the count under each bar */
export function CourtBars({ data }: { data: { label: string; lines: number; winPct: number; pts: number }[] }) {
  return (
    <div>
      <div className="mt-2 flex h-28 items-end gap-2" role="img" aria-label="Courts won by court number">
        {data.map((d) => (
          <div key={d.label} className="flex flex-1 flex-col items-center justify-end gap-1">
            <span className="text-xs tabular-nums text-soft">{d.lines ? `${Math.round(d.winPct * 100)}%` : ""}</span>
            <div className="w-full rounded-t bg-court" style={{ height: `${d.lines ? Math.max(4, d.winPct * 80) : 0}px`, opacity: d.lines ? 0.85 : 0 }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-2 border-t border-rule pt-1">
        {data.map((d) => (
          <div key={d.label} className="flex-1 text-center text-xs">
            <div className="font-semibold">#{d.label}</div>
            <div className="text-soft">{d.lines} played</div>
          </div>
        ))}
      </div>
      <p className="muted mt-1">Bar height is the share of courts won on that court number.</p>
    </div>
  );
}
