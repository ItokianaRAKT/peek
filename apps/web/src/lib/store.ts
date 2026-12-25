import { create } from "zustand";
import { getProjects } from "./api/services.ts";
import type { Project } from "./schemas/project.ts";

type ProjectsState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "success"; items: Project[] };

type PeekStore = {
  projects: ProjectsState;
  projectId: string | null;
  loadProjects: () => Promise<void>;
  selectProject: (id: string) => void;
};

export const usePeekStore = create<PeekStore>()((set, get) => ({
  projects: { status: "loading" },
  projectId: null,
  loadProjects: async () => {
    set({ projects: { status: "loading" } });
    try {
      const items = await getProjects();
      const current = items.find((project) => project.id === get().projectId);
      set({
        projects: { status: "success", items },
        projectId: (current ?? items[0])?.id ?? null,
      });
    } catch (error) {
      set({ projects: { status: "error", message: error instanceof Error ? error.message : String(error) } });
    }
  },
  selectProject: (projectId) => set({ projectId }),
}));

export function useActiveProject() {
  return usePeekStore(({ projects, projectId }) =>
    projects.status === "success" ? projects.items.find((project) => project.id === projectId) : undefined,
  );
}
