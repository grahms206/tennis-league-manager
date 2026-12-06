/** Column heading for a match: short date on top, opponent written sideways so many columns fit on a phone */
export function MatchHeader({ date, opponent, home }: { date: string; opponent: string; home: boolean }) {
  return (
    <th scope="col" className="px-0 pb-1 align-bottom font-normal" title={`${date} ${home ? "v" : "@"} ${opponent}`}>
      <div className="mx-auto flex h-32 items-end justify-center overflow-hidden">
        <span className="whitespace-nowrap text-xs leading-none" style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}>
          {home ? "v " : "@ "}{opponent}
        </span>
      </div>
      <div className="mt-1 text-[10px] font-semibold tabular-nums leading-none">{date}</div>
    </th>
  );
}
