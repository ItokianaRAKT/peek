"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { usePeekStore } from "@/lib/store";

export function ProjectSelector() {
  const projects = usePeekStore((state) => state.projects);
  const projectId = usePeekStore((state) => state.projectId);
  const selectProject = usePeekStore((state) => state.selectProject);
  const loadProjects = usePeekStore((state) => state.loadProjects);
  const pathname = usePathname();
  const router = useRouter();
  const items = projects.status === "success" ? projects.items : [];

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  return (
    <select
      aria-label="Project"
      value={projectId ?? ""}
      disabled={items.length === 0}
      onChange={(event) => {
        selectProject(event.target.value);
        // Drops ?trace=, which points to a trace of the previous project.
        router.replace(pathname);
      }}
      className="w-full min-w-0 rounded-md border border-border bg-surface px-2 py-1.5 text-sm disabled:text-muted"
    >
      {items.length === 0 && (
        <option value="">{projects.status === "loading" ? "Loading…" : "No project"}</option>
      )}
      {items.map((project) => (
        <option key={project.id} value={project.id}>
          {project.name}
        </option>
      ))}
    </select>
  );
}
