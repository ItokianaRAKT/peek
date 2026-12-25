import type { Metadata } from "next";
import { ArenaView } from "@/components/arena/arena-view";
import { ProjectGate } from "@/components/project-gate";

export const metadata: Metadata = { title: "Arena" };

export default function ArenaPage() {
  return (
    <ProjectGate>
      <ArenaView />
    </ProjectGate>
  );
}
