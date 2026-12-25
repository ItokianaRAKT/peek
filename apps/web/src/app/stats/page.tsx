import type { Metadata } from "next";
import { ProjectGate } from "@/components/project-gate";
import { StatsView } from "@/components/stats/stats-view";

export const metadata: Metadata = { title: "Stats" };

export default function StatsPage() {
  return (
    <ProjectGate>
      <StatsView />
    </ProjectGate>
  );
}
