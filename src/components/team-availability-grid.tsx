import { AvailabilityCell } from "./availability-cell";
import { MatchHeader } from "./match-header";

export const MIN_YES = 12;

type Status = "yes" | "maybe" | "no" | "";
export type TeamGridMatch = { week: number; date: string; time: string; opponent: string; home: boolean };
export type TeamGridPlayer = { entryId: string; name: string; sub: boolean };

/** Captain's view: a row per player with their one answer per match, then per-match totals and a short-handed alert */
export function TeamAvailabilityGrid({ teamId, matches, players, answer, editable }: {
  teamId: string; matches: TeamGridMatch[]; players: TeamGridPlayer[];
  answer: (entryId: string, week: number) => Status; editable: boolean;
}) {
  const count = (week: number, v: Status) => players.filter((p) => answer(p.entryId, week) === v).length;
  const short = matches.filter((m) => count(m.week, "yes") < MIN_YES);
  return (
    <div className="space-y-2">
      {short.length > 0 && (
        <div className="rounded-lg border border-alert bg-alert-light p-3 text-sm">
          <strong>Fewer than {MIN_YES} players have said yes for {short.length} {short.length === 1 ? "match" : "matches"}:</strong>{" "}
          {short.map((m) => `${m.date} (${count(m.week, "yes")})`).join(", ")}
        </div>
      )}
      <table className="w-full table-fixed border-collapse text-sm">
        <colgroup><col className="w-32 sm:w-44" />{matches.map((m) => <col key={m.week} />)}</colgroup>
        <thead>
          <tr><th />{matches.map((m) => <MatchHeader key={m.week} date={m.date} time={m.time} opponent={m.opponent} home={m.home} />)}</tr>
        </thead>
        <tbody>
          {players.map((p) => (
            <tr key={p.entryId} className="border-t border-rule">
              <th scope="row" className="truncate py-1 pr-1 text-left font-normal">{p.name}{p.sub && <span className="text-xs text-soft"> (sub)</span>}</th>
              {matches.map((m) => (
                <td key={m.week} className="p-0.5 text-center">
                  <AvailabilityCell entryId={p.entryId} teamId={teamId} week={m.week} value={answer(p.entryId, m.week)} editable={editable} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t-2 border-ink">
          <tr>
            <th scope="row" className="py-1 text-left">Yes</th>
            {matches.map((m) => {
              const n = count(m.week, "yes");
              return <td key={m.week} className={`text-center font-bold tabular-nums ${n < MIN_YES ? "bg-alert-light text-alert" : "text-court"}`} title={n < MIN_YES ? `Only ${n} yes; ${MIN_YES} needed` : undefined}>{n}{n < MIN_YES && "!"}</td>;
            })}
          </tr>
          {([["maybe", "Maybe"], ["no", "No"], ["", "No reply"]] as const).map(([v, label]) => (
            <tr key={v}>
              <th scope="row" className="py-0.5 text-left font-normal text-soft">{label}</th>
              {matches.map((m) => <td key={m.week} className="text-center tabular-nums text-soft">{count(m.week, v)}</td>)}
            </tr>
          ))}
        </tfoot>
      </table>
      <p className="text-xs text-soft">Y = yes, M = maybe, N = no. {MIN_YES} players are needed for six courts. {editable ? "Tap a cell to change a player's answer." : ""}</p>
    </div>
  );
}
