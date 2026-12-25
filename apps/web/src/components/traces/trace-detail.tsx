"use client";

import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";
import { ErrorState, LoadingState } from "@/components/states";
import { RoleLabel, SectionTitle, TextBlock } from "@/components/text-block";
import { getTraceById } from "@/lib/api/services";
import { formatCost, formatCount, formatDateTime, formatLatency } from "@/lib/format";
import { usePeekStore } from "@/lib/store";
import { useQuery } from "@/lib/use-query";
import { StatusDot } from "./status-dot";

export function TraceDetail({ id }: { id: string }) {
  const query = useQuery(id, (signal) => getTraceById(id, signal));
  const replayInArena = usePeekStore((state) => state.replayInArena);
  const router = useRouter();

  if (query.status === "loading") return <LoadingState label="Loading trace" />;
  if (query.status === "error") return <ErrorState message={query.message} onRetry={query.retry} />;

  const trace = query.data;
  return (
    <article>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-6 py-4">
        <div>
          <h2 className="font-semibold">Trace Details</h2>
          <time dateTime={trace.startedAt} className="text-xs text-muted">
            {formatDateTime(trace.startedAt)}
          </time>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
          <span className="font-mono text-xs break-all text-muted">{trace.id}</span>
          <button
            type="button"
            onClick={() => {
              replayInArena(trace);
              router.push("/arena");
            }}
            className="flex items-center gap-2 rounded-md border border-border bg-raised px-3 py-1.5 text-sm font-medium hover:border-muted"
          >
            Replay in Arena <Icon name="arrowRight" />
          </button>
        </div>
      </header>

      <div className="@container flex flex-col gap-6 p-6">
        <dl className="grid grid-cols-2 gap-3 @xl:grid-cols-4">
          <Kpi label="Latency">{formatLatency(trace.latencyMs)}</Kpi>
          <Kpi label="Tokens">
            {formatCount(trace.promptTokens)} → {formatCount(trace.completionTokens)}
          </Kpi>
          <Kpi label="Cost">{formatCost(trace.costUsd)}</Kpi>
          <Kpi label="Status">
            <StatusDot status={trace.status} className="mr-2" />
            {trace.status === "error" ? "Error" : "Success"}
          </Kpi>
        </dl>

        {trace.error && (
          <section className="rounded-md border border-danger/40 p-3 text-sm">
            <h3 className="font-mono text-xs text-danger">{trace.error.code}</h3>
            <p className="mt-1 break-words whitespace-pre-wrap">{trace.error.message}</p>
          </section>
        )}
        <TextBlock title="Prompt">
          {trace.systemPrompt && (
            <>
              <RoleLabel>system</RoleLabel>
              {trace.systemPrompt}
              {"\n\n"}
            </>
          )}
          <RoleLabel>user</RoleLabel>
          {trace.userPrompt}
        </TextBlock>
        {trace.response ? (
          <TextBlock title="Response">{trace.response}</TextBlock>
        ) : (
          !trace.error && (
            <section className="flex flex-col gap-2">
              <SectionTitle>Response</SectionTitle>
              <p className="text-sm text-muted">No answer was recorded. This is expected for a streamed call.</p>
            </section>
          )
        )}

        <section className="flex flex-col gap-2">
          <SectionTitle>Metadata</SectionTitle>
          <dl className="grid grid-cols-[auto_1fr] gap-x-12 gap-y-2 text-sm">
            {Object.entries({
              provider: trace.provider,
              model: trace.model,
              ...trace.metadata,
            }).map(([name, value]) => (
              <div key={name} className="contents">
                <dt className="text-muted capitalize">{name}</dt>
                <dd className="break-all">{String(value)}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </article>
  );
}

function Kpi({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-lg border border-border bg-surface p-3">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-1 font-mono text-sm font-semibold break-words">{children}</dd>
    </div>
  );
}
