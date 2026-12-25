import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/states";
import { ProjectGate } from "@/components/project-gate";
import { TracesView } from "@/components/traces/traces-view";

export const metadata: Metadata = { title: "Traces" };

export default function TracesPage() {
  return (
    <Suspense fallback={<LoadingState label="Loading traces" />}>
      <ProjectGate>
        <TracesView />
      </ProjectGate>
    </Suspense>
  );
}
