"use client";

import { usePeekStore } from "@/lib/store";
import { EmptyState, ErrorState, LoadingState } from "./states";

/** Renders the page once the projects, loaded by the sidebar selector, are there. */
export function ProjectGate({ children }: { children: React.ReactNode }) {
  const projects = usePeekStore((state) => state.projects);
  const loadProjects = usePeekStore((state) => state.loadProjects);

  if (projects.status === "loading") return <LoadingState label="Loading projects" />;
  if (projects.status === "error") return <ErrorState message={projects.message} onRetry={loadProjects} />;
  if (projects.items.length === 0) {
    return <EmptyState title="No projects yet" description="Projects appear here once the server has one." />;
  }
  return children;
}
