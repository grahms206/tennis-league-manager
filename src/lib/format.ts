export function fmtTime(t: string): string {
  const [h, m] = t.split(":").map(Number);
  const hh = ((h + 11) % 12) + 1;
  return `${hh}:${String(m).padStart(2, "0")} ${h >= 12 ? "pm" : "am"}`;
}

export function fmtDate(d: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric" }): string {
  return new Date(d + "T12:00:00").toLocaleDateString("en-US", opts);
}

export function fmtPts(n: number | null | undefined): string {
  if (n == null) return "–";
  const r = Math.round(n * 100) / 100;
  return Number.isInteger(r) ? String(r) : String(r).replace(/^0\./, ".");
}

export function signed(n: number): string {
  return n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : "0";
}

export const roundLabel: Record<string, string> = {
  regular: "Regular season",
  quarterfinal: "Quarterfinal",
  semifinal: "Semifinal",
  final: "Final",
};

export const statusLabel: Record<string, string> = {
  scheduled: "Not played yet",
  draft: "Home captain reviewing",
  submitted: "Waiting on away captain",
  disputed: "Disputed, back with home captain",
  confirmed: "Confirmed by both captains",
};
