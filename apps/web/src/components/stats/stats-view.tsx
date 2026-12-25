"use client";

import { useState } from "react";
import { PageHeader } from "@/components/page-header";
import { ResizeHandle } from "@/components/resize-handle";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { getStats } from "@/lib/api/services";
import { statsRangeSchema, type StatsRange } from "@peek/shared";
import { useActiveProject } from "@/lib/store";
import { useQuery } from "@/lib/use-query";
import { ActivityChart } from "./activity-chart";
import { KpiCards } from "./kpi-cards";
import { ModelTable } from "./model-table";
import { RecentErrors } from "./recent-errors";

export function StatsView() {
  const project = useActiveProject();
  const [range, setRange] = useState<StatsRange>("7d");

  return (
    <>
      <PageHeader title="Stats" description="Usage, latency, and error monitoring">
        <select
          aria-label="Period"
          value={range}
          onChange={(event) => setRange(statsRangeSchema.parse(event.target.value))}
          className="rounded-md border border-border bg-surface py-1.5 pr-8 pl-3 text-sm"
        >
          <option value="7d">Last 7 Days</option>
          <option value="30d">Last 30 Days</option>
        </select>
      </PageHeader>
      {project && <StatsContent projectId={project.id} range={range} />}
    </>
  );
}

function StatsContent({ projectId, range }: { projectId: string; range: StatsRange }) {
  const query = useQuery(`${projectId}:${range}`, (signal) => getStats(projectId, range, signal));

  if (query.status === "loading") return <LoadingState label="Loading stats" />;
  if (query.status === "error") return <ErrorState message={query.message} onRetry={query.retry} />;

  const stats = query.data;
  if (stats.totalRequests === 0) {
    return <EmptyState title="No activity in this period" description="Stats appear after the first model call." />;
  }
  return (
    <div className="flex flex-col gap-5 p-6">
      <KpiCards stats={stats} range={range} />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,var(--panel-stats,1fr))_1.25rem_minmax(0,1fr)] xl:gap-x-0">
        <Panel title="Model Breakdown">
          <ModelTable models={stats.models} />
        </Panel>
        <ResizeHandle
          variable="--panel-stats"
          label="Resize the model breakdown"
          unit="%"
          min={25}
          max={75}
          className="hidden xl:block"
        />
        <Panel title="Daily Request Volume" note="Last 7 days, UTC">
          <ActivityChart activity={stats.activity} />
        </Panel>
      </div>
      <Panel title="Recent Errors & Alerts">
        <RecentErrors errors={stats.recentErrors} />
      </Panel>
    </div>
  );
}

function Panel({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="min-w-0 rounded-lg border border-border bg-surface p-4">
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className="font-medium">{title}</h2>
        {note && <p className="text-xs text-muted">{note}</p>}
      </div>
      {children}
    </section>
  );
}
