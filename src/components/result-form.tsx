"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { computeLinePoints } from "@/lib/scoring";
import type { DraftLine, DraftResult, DraftPlayer } from "@/lib/draft";
import { saveDraft, uploadScorecard } from "@/app/actions";

export type PlayerOption = { id: string; name: string; ntrp: number | null; team: "home" | "away" | null };

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : String(n).replace(/^0\./, "."));

export function ResultForm(props: {
  matchId: string; homeName: string; awayName: string; initial: DraftResult; players: PlayerOption[];
  photoUrl: string | null; readerOn: boolean; published: boolean; lineWord: string;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<DraftResult>(props.initial);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string[] } | null>(null);
  const [zoom, setZoom] = useState(false);

  const points = useMemo(() => draft.lines.map((l) => computeLinePoints({
    set1: l.set1, set2: l.set2, set2Unfinished: l.set2Unfinished, tiebreak: l.tiebreak,
    tiebreakUnfinished: l.tiebreakUnfinished, forfeitBy: l.forfeitBy,
  })), [draft]);
  const total = points.reduce((a, p) => [a[0] + p.home, a[1] + p.away], [0, 0]);
  const mismatches = draft.lines.filter((l, i) => l.writtenPoints && (l.writtenPoints.home !== points[i].home || l.writtenPoints.away !== points[i].away)).length;

  const update = (i: number, fn: (l: DraftLine) => DraftLine) => {
    if (msg?.kind === "ok") setMsg(null);
    setDraft((d) => ({ ...d, lines: d.lines.map((l, j) => (j === i ? fn(structuredClone(l)) : l)) }));
  };

  const onUpload = (form: FormData) => start(async () => {
    setMsg(null);
    const r = await uploadScorecard(props.matchId, form);
    if (r.error) {
      setMsg({ kind: "err", text: [r.error] });
      router.refresh();
    } else {
      // Load the fresh read-out into the form
      window.location.reload();
    }
  });

  const onSave = (submit: boolean) => start(async () => {
    setMsg(null);
    const r = await saveDraft(props.matchId, JSON.stringify(draft), submit);
    if (r.errors) setMsg({ kind: "err", text: r.errors });
    else if (submit || props.published) router.push(`/matches/${props.matchId}`);
    else setMsg({ kind: "ok", text: ["Draft saved. Only you and league admins can see it."] });
  });

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="space-y-3 lg:sticky lg:top-2 lg:self-start">
        <div className="card">
          <h3>Card photo</h3>
          {props.photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={props.photoUrl} alt="Scorecard photo" onClick={() => setZoom(!zoom)}
              className={`mt-2 w-full cursor-zoom-in rounded-md border border-rule ${zoom ? "fixed inset-2 z-50 m-auto h-[96vh] w-auto max-w-none cursor-zoom-out bg-white object-contain" : ""}`} />
          ) : <p className="muted mt-1">No photo yet.</p>}
          <form action={onUpload} className="mt-3 space-y-2">
            <input type="file" name="photo" accept="image/*" capture="environment" className="block w-full text-sm" required />
            <button className="btn" disabled={pending}>{pending ? "Working…" : props.photoUrl ? "Replace photo and read again" : "Upload and read the card"}</button>
            {!props.readerOn && <p className="muted">Automatic reading isn&apos;t switched on yet; the photo is stored and you type the scores.</p>}
          </form>
        </div>
        {draft.notes.length > 0 && (
          <div className="card-panel text-sm"><b>Notes from the card</b><ul className="list-inside list-disc">{draft.notes.map((n, i) => <li key={i}>{n}</li>)}</ul></div>
        )}
      </div>

      <div className="space-y-3">
        {draft.lines.map((l, i) => (
          <LineEditor key={l.lineNo} line={l} pts={points[i]} players={props.players} lineWord={props.lineWord}
            homeName={props.homeName} awayName={props.awayName} onChange={(fn) => update(i, fn)} />
        ))}
        <div className="card sticky bottom-2 flex flex-wrap items-center gap-3 border-court">
          <div className="text-lg font-extrabold tabular-nums">{props.homeName} {fmt(total[0])} · {props.awayName} {fmt(total[1])}</div>
          <div className="muted">{mismatches ? `${mismatches} line(s) differ from the points written on the card` : "Points match the card where written"}</div>
          <div className="ml-auto flex gap-2">
            {!props.published && <button type="button" className="btn-outline" disabled={pending} onClick={() => onSave(false)}>Save draft</button>}
            <button type="button" className="btn" disabled={pending} onClick={() => onSave(true)}>
              {props.published ? "Save correction" : "Send to away captain"}
            </button>
          </div>
          {msg && (
            <ul className={`w-full text-sm ${msg.kind === "err" ? "text-red-700" : "text-court"}`}>
              {msg.text.map((t, i) => <li key={i}>{t}</li>)}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

function num(v: string): number | null {
  if (v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : null;
}

function ScoreInput({ value, onChange, label }: { value: [number, number] | null; onChange: (v: [number, number] | null) => void; label: string }) {
  const set = (idx: 0 | 1, raw: string) => {
    const n = num(raw);
    const cur: [number | null, number | null] = value ? [...value] : [null, null];
    cur[idx] = n;
    onChange(cur[0] == null && cur[1] == null ? null : [cur[0] ?? 0, cur[1] ?? 0]);
  };
  return (
    <label className="flex items-center gap-1">
      <span className="label w-14">{label}</span>
      <input aria-label={`${label} home`} inputMode="numeric" className="input w-11 text-center" value={value?.[0] ?? ""} onChange={(e) => set(0, e.target.value)} />
      <span>–</span>
      <input aria-label={`${label} away`} inputMode="numeric" className="input w-11 text-center" value={value?.[1] ?? ""} onChange={(e) => set(1, e.target.value)} />
    </label>
  );
}

function PlayerPick({ p, side, players, onChange }: { p: DraftPlayer; side: "home" | "away"; players: PlayerOption[]; onChange: (p: DraftPlayer) => void }) {
  const ours = players.filter((x) => x.team === side);
  const others = players.filter((x) => x.team !== side);
  const unknown = !p.playerId && !p.newName && p.written;
  const lowConf = p.playerId && p.confidence != null && p.confidence < 0.9;
  return (
    <div className={`rounded-md p-1 ${unknown || lowConf ? "bg-ball-light" : ""}`}>
      {p.written && <div className="text-xs text-soft">Card: “{p.written}”</div>}
      <select className="input w-full" value={p.playerId ?? (p.newName != null ? "__new" : "")}
        onChange={(e) => {
          const v = e.target.value;
          if (v === "__new") onChange({ ...p, playerId: null, newName: p.written || "", isSub: true, confidence: 1 });
          else {
            const opt = players.find((x) => x.id === v);
            onChange({ ...p, playerId: v || null, newName: undefined, isSub: opt ? opt.team !== side : p.isSub, confidence: 1 });
          }
        }}>
        <option value="">Pick a player…</option>
        <optgroup label="Team roster">{ours.map((x) => <option key={x.id} value={x.id}>{x.name}{x.ntrp ? ` (${x.ntrp.toFixed(1)})` : ""}</option>)}</optgroup>
        <optgroup label="Other players (subs)">{others.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>
        <option value="__new">+ Someone new…</option>
      </select>
      {p.newName != null && !p.playerId && (
        <input className="input mt-1 w-full" placeholder="Full name of new player" value={p.newName} onChange={(e) => onChange({ ...p, newName: e.target.value })} />
      )}
      <label className="mt-0.5 flex items-center gap-1 text-xs text-soft">
        <input type="checkbox" checked={p.isSub} onChange={(e) => onChange({ ...p, isSub: e.target.checked })} /> sub
      </label>
    </div>
  );
}

function LineEditor({ line, pts, players, onChange, homeName, awayName, lineWord }: {
  line: DraftLine; pts: ReturnType<typeof computeLinePoints>; players: PlayerOption[]; lineWord: string;
  homeName: string; awayName: string; onChange: (fn: (l: DraftLine) => DraftLine) => void;
}) {
  const differs = line.writtenPoints && (line.writtenPoints.home !== pts.home || line.writtenPoints.away !== pts.away);
  const flags = [...line.flags, ...pts.warnings, ...(differs ? [`Card says ${fmt(line.writtenPoints!.home)}–${fmt(line.writtenPoints!.away)}; the rules give ${fmt(pts.home)}–${fmt(pts.away)}`] : [])];
  return (
    <div className={`card space-y-2 ${flags.length ? "border-ball" : ""}`}>
      <div className="flex flex-wrap items-center gap-3">
        <h3>{lineWord} {line.lineNo}</h3>
        <label className="flex items-center gap-1 text-sm"><span className="label">Court</span>
          <input inputMode="numeric" className="input w-14" value={line.court ?? ""} onChange={(e) => onChange((l) => ({ ...l, court: num(e.target.value) }))} />
        </label>
        <label className="flex items-center gap-1 text-sm"><span className="label">Forfeit</span>
          <select className="input" value={line.forfeitBy ?? ""} onChange={(e) => onChange((l) => ({ ...l, forfeitBy: (e.target.value || null) as DraftLine["forfeitBy"] }))}>
            <option value="">None</option><option value="home">{homeName} forfeits</option><option value="away">{awayName} forfeits</option>
          </select>
        </label>
        <div className="ml-auto text-right">
          <div className="font-extrabold tabular-nums">{fmt(pts.home)} – {fmt(pts.away)}</div>
          <div className="text-xs text-soft">points</div>
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {(["home", "away"] as const).map((side) => (
          <div key={side}>
            <div className="label">{side === "home" ? homeName : awayName}</div>
            <div className="grid grid-cols-2 gap-1">
              {line[side].map((p, i) => (
                <PlayerPick key={i} p={p} side={side} players={players}
                  onChange={(np) => onChange((l) => { l[side][i] = np; return l; })} />
              ))}
            </div>
          </div>
        ))}
      </div>
      {!line.forfeitBy && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <ScoreInput label="Set 1" value={line.set1} onChange={(v) => onChange((l) => ({ ...l, set1: v }))} />
          <ScoreInput label="Set 2" value={line.set2} onChange={(v) => onChange((l) => ({ ...l, set2: v }))} />
          <ScoreInput label="Tiebreak" value={line.tiebreak} onChange={(v) => onChange((l) => ({ ...l, tiebreak: v }))} />
          <label className="flex items-center gap-1 text-xs text-soft">
            <input type="checkbox" checked={line.set2Unfinished} onChange={(e) => onChange((l) => ({ ...l, set2Unfinished: e.target.checked }))} /> set 2 stopped by time
          </label>
        </div>
      )}
      {flags.length > 0 && (
        <ul className="list-inside list-disc rounded-md bg-ball-light p-2 text-sm">
          {flags.map((f, i) => <li key={i}>{f}</li>)}
        </ul>
      )}
    </div>
  );
}
