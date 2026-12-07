import { bracket, bracketNights, type BracketSlot } from "@/lib/playoffs";
import { fmtDate, fmtTime } from "@/lib/format";
import type { ScheduleRow } from "@/lib/queries";

const SLOT_TIMES = ["18:00", "19:15", "20:30"];
const ROUND_TITLE: Record<string, string> = { quarterfinal: "Quarterfinals", semifinal: "Semifinals", final: "Final" };

type Side = { seed?: number; text: string };
type Box = { top: Side; bottom: Side | null; when: string };

function addDays(iso: string, days: number) {
  const d = new Date(iso + "T12:00:00");
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Playoff picture as a bracket. First-round dates follow the regular season
 * (one Monday per night, 6:00 / 7:15 / 8:30 slots) unless the league has
 * already scheduled the match; later rounds show TBD.
 */
function Line({ side }: { side: Side | null }) {
  return (
    <div className="flex items-baseline gap-1.5 truncate px-2 py-1">
      {side?.seed != null && <span className="w-4 shrink-0 text-xs text-soft tabular-nums">{side.seed}</span>}
      <span className={side?.seed != null ? "truncate font-medium" : "truncate pr-1 italic text-soft"}>{side ? side.text : "Bye"}</span>
    </div>
  );
}

function MatchBox({ box, fromLeft }: { box: Box; fromLeft: boolean }) {
  return (
    <div className="relative flex flex-1 items-center py-2">
      {fromLeft && <span aria-hidden className="absolute -left-4 top-1/2 w-4 border-t border-ink/30" />}
      <div className={`w-full overflow-hidden rounded-lg border bg-white text-sm ${box.bottom ? "border-rule" : "border-dashed border-rule"}`}>
        <Line side={box.top} />
        {box.bottom && <div className="border-t border-rule"><Line side={box.bottom} /></div>}
        <p className="border-t border-panel bg-panel px-2 py-0.5 text-xs text-soft">{box.when}</p>
      </div>
    </div>
  );
}

export function PlayoffBracket({ teams, schedule }: { teams: { teamId: string; teamName: string }[]; schedule: ScheduleRow[] }) {
  const n = teams.length;
  const { rounds, first } = bracket(n);
  const team = (seed: number): Side => ({ seed, text: teams[seed - 1]?.teamName ?? `Seed ${seed}` });
  const lastRegular = schedule.filter((m) => m.round === "regular").map((m) => m.matchDate).sort().at(-1);
  const nights = bracketNights(n);

  const firstWhen = (slot: BracketSlot) => {
    if (slot.low == null) return "Bye to the next round";
    const ids = [teams[slot.high - 1]?.teamId, teams[slot.low - 1]?.teamId];
    const booked = schedule.find((m) => m.round !== "regular" && ids.includes(m.homeTeamId) && ids.includes(m.awayTeamId));
    if (booked) return `${fmtDate(booked.matchDate)} · ${fmtTime(booked.startTime)}`;
    const night = nights.findIndex((ps) => ps.some((p) => p.high === slot.high));
    const slotNo = nights[night].findIndex((p) => p.high === slot.high);
    if (!lastRegular) return "Date and time TBD";
    return `${fmtDate(addDays(lastRegular, 7 * (night + 1)))} · ${fmtTime(SLOT_TIMES[slotNo])}`;
  };
  const winnerOf = (slot: BracketSlot): Side => (slot.low == null ? team(slot.high) : { text: `Winner ${slot.high} v ${slot.low}` });

  // Build each round's boxes; a later round takes the winners of each pair before it
  const columns: Box[][] = [first.map((s) => ({ top: team(s.high), bottom: s.low == null ? null : team(s.low), when: firstWhen(s) }))];
  let feeders: Side[] = first.map(winnerOf);
  for (let r = 1; r < rounds.length; r++) {
    const boxes: Box[] = [];
    for (let i = 0; i < feeders.length; i += 2) boxes.push({ top: feeders[i], bottom: feeders[i + 1], when: "Date and time TBD" });
    columns.push(boxes);
    feeders = boxes.map((_, i) => ({ text: `Winner ${rounds[r] === "semifinal" ? "semifinal" : "match"} ${i + 1}` }));
  }

  return (
    <div className="overflow-x-auto pb-2">
      <div className="flex min-w-max gap-8">
        {columns.map((boxes, c) => (
          <div key={c} className="flex w-56 flex-col">
            <h3 className="mb-2 text-sm">{ROUND_TITLE[rounds[c]]}</h3>
            <div className="flex flex-1 flex-col">
              {c < columns.length - 1
                ? Array.from({ length: Math.ceil(boxes.length / 2) }, (_, g) => (
                    // A pair feeding one box in the next round, joined by a bracket arm
                    <div key={g} className="relative flex flex-1 flex-col">
                      <span aria-hidden className="absolute -right-4 top-1/4 bottom-1/4 w-4 border-y border-r border-ink/30" />
                      {boxes.slice(g * 2, g * 2 + 2).map((box, i) => <MatchBox key={i} box={box} fromLeft={c > 0} />)}
                    </div>
                  ))
                : boxes.map((box, i) => <MatchBox key={i} box={box} fromLeft={c > 0} />)}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
