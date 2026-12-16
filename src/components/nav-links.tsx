"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

/** Menu tabs. The page you're on sits on a ball-yellow baseline; on phones the row scrolls sideways. */
export function NavLinks({ links }: { links: [string, string][] }) {
  const path = usePathname();
  const isActive = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`))
    // The league schedule is reached from Schedule & Availability
    || (href === "/availability" && path.startsWith("/schedule"));
  const bar = useRef<HTMLElement>(null);
  // On phones the tab row scrolls: keep the current page's tab in view
  useEffect(() => {
    const el = bar.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (el && bar.current) bar.current.scrollLeft = el.offsetLeft - 16;
  }, [path]);
  return (
    <nav ref={bar} className="-mx-4 flex gap-1 overflow-x-auto px-4 text-sm [scrollbar-width:none]">
      {links.map(([href, label]) => {
        const on = isActive(href);
        return (
          <Link
            key={href} href={href} aria-current={on ? "page" : undefined}
            className={`relative shrink-0 whitespace-nowrap px-3 py-3 first:-ml-3 hover:no-underline ${
              on
                ? "font-semibold text-white after:absolute after:inset-x-3 after:bottom-0 after:h-[3px] after:rounded-t after:bg-ball"
                : "text-white/70 hover:text-white"
            }`}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
