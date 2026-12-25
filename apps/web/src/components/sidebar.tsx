import { Suspense } from "react";
import { Icon } from "./icons";
import { NavLinks } from "./nav-links";
import { ProjectSelector } from "./project-selector";
import { ServerStatus } from "./server-status";

export function Sidebar() {
  return (
    <aside className="flex shrink-0 flex-col gap-3 border-b border-border p-3 md:w-60 md:gap-5 md:border-r md:border-b-0">
      <div className="flex items-center gap-2 px-2 pt-1 text-sm font-medium">
        <Icon name="eye" className="size-5 text-accent" />
        Peek <span className="font-normal text-muted">v1.0.0</span>
      </div>
      <Suspense>
        <ProjectSelector />
        <NavLinks />
      </Suspense>
      <div className="border-border px-2 md:mt-auto md:border-t md:pt-3">
        <ServerStatus />
      </div>
    </aside>
  );
}
