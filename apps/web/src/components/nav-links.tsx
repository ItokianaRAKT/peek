"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./icons";

const LINKS = [
  { href: "/traces", label: "Traces", icon: "traces" },
  { href: "/arena", label: "Arena", icon: "arena" },
  { href: "/stats", label: "Stats", icon: "stats" },
] as const;

export function NavLinks() {
  const pathname = usePathname();

  return (
    <nav aria-label="Main" className="flex gap-1 px-3 pb-3 md:flex-col">
      {LINKS.map(({ href, label, icon }) => {
        const active = pathname === href;
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`flex items-center gap-2.5 rounded-md px-3 py-2 text-sm ${
              active ? "bg-accent/10 text-accent" : "text-muted hover:bg-surface hover:text-foreground"
            }`}
          >
            <Icon name={icon} />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
