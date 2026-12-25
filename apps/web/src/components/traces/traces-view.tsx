"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { ResizeHandle } from "@/components/resize-handle";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { getTraces } from "@/lib/api/services";
import type { Project, TraceFilters } from "@peek/shared";
import { useActiveProject } from "@/lib/store";
import { useQuery } from "@/lib/use-query";
import { TraceDetail } from "./trace-detail";
import { TraceFiltersBar } from "./trace-filters";
import { TraceList } from "./trace-list";

export function TracesView() {
  const project = useActiveProject();
  // The key resets the filters, whose models belong to one project.
  return project && <ProjectTraces key={project.id} project={project} />;
}

function ProjectTraces({ project }: { project: Project }) {
  const [filters, setFilters] = useState<TraceFilters>({});
  const query = useQuery(JSON.stringify([project.id, filters]), (signal) =>
    getTraces(project.id, filters, signal),
  );
  const requestedId = useSearchParams().get("trace");
  const selectedId = requestedId ?? (query.status === "success" ? query.data[0]?.id : undefined);
  const filtered = Object.values(filters).some(Boolean);

  return (
    <div className="flex h-full flex-col lg:flex-row">
      <section
        aria-label="Trace list"
        className="flex max-h-1/2 min-h-0 shrink-0 flex-col border-b border-border lg:max-h-none lg:w-(--panel-trace-list,24rem) lg:max-w-3/5 lg:border-b-0"
      >
        <h1 className="sr-only">Traces</h1>
        <TraceFiltersBar models={project.models} filters={filters} onChange={setFilters} />
        <div className="min-h-0 flex-1 overflow-y-auto">
          {query.status === "loading" && <LoadingState label="Loading traces" />}
          {query.status === "error" && <ErrorState message={query.message} onRetry={query.retry} />}
          {query.status === "success" &&
            (query.data.length > 0 ? (
              <TraceList traces={query.data} selectedId={selectedId} />
            ) : filtered ? (
              <EmptyState title="No matching traces" description="Change the search or the filters." />
            ) : (
              <EmptyState title="No traces yet" description="Model calls from this project appear here." />
            ))}
        </div>
      </section>
      <ResizeHandle
        variable="--panel-trace-list"
        label="Resize the trace list"
        unit="px"
        min={280}
        max={800}
        className="hidden w-px bg-border lg:block"
      />
      <section aria-label="Trace details" className="min-h-0 min-w-0 flex-1 overflow-y-auto">
        {selectedId ? (
          <TraceDetail id={selectedId} />
        ) : (
          query.status === "success" && (
            <EmptyState title="No trace selected" description="Select a trace to inspect it." />
          )
        )}
      </section>
    </div>
  );
}
