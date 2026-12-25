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
    <nav aria-label="Main" className="flex gap-1 md:flex-col">
      {LINKS.map(({ href, label, icon }) => {
        const active = pathname === href;
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm ${
              active ? "bg-raised text-foreground" : "text-muted hover:bg-surface hover:text-foreground"
            }`}
          >
            <Icon name={icon} className={`size-4 ${active ? "text-accent" : ""}`} />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
