import Link from "next/link";
import { fmtPts, statusLabel } from "@/lib/format";

export function StatusChip({ status }: { status: string }) {
  const cls = status === "confirmed" ? "chip-green" : status === "submitted" || status === "disputed" || status === "draft" ? "chip-ball" : "chip";
  return <span className={cls}>{statusLabel[status] ?? status}</span>;
}

export function Score({ home, away }: { home: number | null; away: number | null }) {
  if (home == null || away == null) return <span className="text-soft">–</span>;
  return <span className="tabular-nums font-semibold">{fmtPts(home)} – {fmtPts(away)}</span>;
}

export function TeamLink({ id, name }: { id: string; name: string }) {
  return <Link href={`/teams/${id}`}>{name}</Link>;
}

export function PlayerLink({ id, name, sub }: { id: string; name: string; sub?: boolean }) {
  return (
    <>
      <Link href={`/players/${id}`}>{name}</Link>
      {sub && <span className="ml-1 text-xs text-soft">(sub)</span>}
    </>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="card-panel muted">{children}</p>;
}

export function Stat({ value, label }: { value: React.ReactNode; label: string }) {
  return (
    <div className="card-panel">
      <div className="text-2xl font-extrabold tabular-nums">{value}</div>
      <div className="muted">{label}</div>
    </div>
  );
}
