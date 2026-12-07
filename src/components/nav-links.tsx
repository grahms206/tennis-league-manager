"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Menu links; the page you're on is bold and underlined */
export function NavLinks({ links }: { links: [string, string][] }) {
  const path = usePathname();
  const isActive = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`))
    // The league schedule is reached from Schedule & Availability
    || (href === "/availability" && path.startsWith("/schedule"));
  return (
    <nav className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {links.map(([href, label]) => {
        const on = isActive(href);
        return (
          <Link
            key={href} href={href} aria-current={on ? "page" : undefined}
            className={on ? "font-bold text-white underline decoration-2 underline-offset-4" : "text-white/90 hover:text-white"}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
