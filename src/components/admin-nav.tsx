import Link from "next/link";

const PAGES = [
  ["/admin", "Results desk"],
  ["/admin/season", "Season & teams"],
  ["/admin/people", "People & roles"],
] as const;

/** Buttons in the upper right of every Admin page; the page you're on is filled in */
export function AdminNav({ current, seasonId }: { current: (typeof PAGES)[number][0]; seasonId: string }) {
  return (
    <nav aria-label="Admin pages" className="flex flex-wrap gap-2">
      {PAGES.map(([href, label]) => (
        <Link key={href} href={href} className={href === current ? "btn" : "btn-outline"} aria-current={href === current ? "page" : undefined}>
          {label}
        </Link>
      ))}
      <a className="btn-outline" href={`/api/export/lines?season=${seasonId}&forfeits=1`}>Export season CSV</a>
    </nav>
  );
}
