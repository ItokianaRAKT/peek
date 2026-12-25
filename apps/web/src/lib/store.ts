import { create } from "zustand";
import { getProjects } from "./api/services.ts";
import type { Project } from "./schemas/project.ts";
import type { Trace } from "./schemas/trace.ts";

type ProjectsState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "success"; items: Project[] };

/** `key` changes on every replay, so the arena form starts over from the new prompt. */
type ArenaDraft = { key: number; systemPrompt: string; prompt: string };

type PeekStore = {
  projects: ProjectsState;
  projectId: string | null;
  loadProjects: () => Promise<void>;
  selectProject: (id: string) => void;
  arenaDraft: ArenaDraft;
  replayInArena: (trace: Trace) => void;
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
  arenaDraft: { key: 0, systemPrompt: "", prompt: "" },
  replayInArena: ({ systemPrompt, userPrompt }) =>
    set(({ arenaDraft }) => ({
      arenaDraft: { key: arenaDraft.key + 1, systemPrompt: systemPrompt ?? "", prompt: userPrompt },
    })),
}));

export function useActiveProject() {
  return usePeekStore(({ projects, projectId }) =>
    projects.status === "success" ? projects.items.find((project) => project.id === projectId) : undefined,
  );
}
