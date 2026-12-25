import { Suspense } from "react";
import { Icon } from "./icons";
import { NavLinks } from "./nav-links";
import { ProjectSelector } from "./project-selector";
import { ServerStatus } from "./server-status";

export function Sidebar() {
  return (
    <aside className="flex shrink-0 flex-col border-b border-border md:w-(--panel-sidebar,15rem) md:border-b-0">
      <div className="flex items-center gap-2.5 px-5 py-4 md:border-b md:border-border md:py-5">
        <Icon name="eye" className="size-6 text-accent" />
        <span className="text-lg font-semibold">Peek</span>
        <span className="ml-auto rounded-full border border-border px-2 py-0.5 text-xs text-muted">v1.0.0</span>
      </div>
      <Suspense>
        <div className="flex flex-col px-3 pb-3 md:pt-3">
          <ProjectSelector />
        </div>
        <NavLinks />
      </Suspense>
      <div className="border-t border-border px-5 py-3 md:mt-auto md:py-4">
        <ServerStatus />
      </div>
    </aside>
  );
}
