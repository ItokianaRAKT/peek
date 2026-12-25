"use client";

import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";
import { Pill } from "@/components/pill";
import { ErrorState, LoadingState } from "@/components/states";
import { TextBlock } from "@/components/text-block";
import { getTraceById } from "@/lib/api/services";
import { formatCost, formatCount, formatDateTime, formatLatency } from "@/lib/format";
import { usePeekStore } from "@/lib/store";
import { useQuery } from "@/lib/use-query";
import { StatusBadge } from "./status-badge";

export function TraceDetail({ id }: { id: string }) {
  const query = useQuery(id, (signal) => getTraceById(id, signal));
  const replayInArena = usePeekStore((state) => state.replayInArena);
  const router = useRouter();

  if (query.status === "loading") return <LoadingState label="Loading trace" />;
  if (query.status === "error") return <ErrorState message={query.message} onRetry={query.retry} />;

  const trace = query.data;
  return (
    <article className="flex flex-col gap-6 p-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="text-lg font-medium break-words">{trace.model}</h2>
          <p className="font-mono text-xs break-all text-muted">{trace.id}</p>
          <StatusBadge status={trace.status} />
        </div>
        <button
          type="button"
          onClick={() => {
            replayInArena(trace);
            router.push("/arena");
          }}
          className="flex items-center gap-2 rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-background hover:bg-accent/90"
        >
          Replay in Arena <Icon name="arrowRight" />
        </button>
      </header>

      <dl className="flex flex-wrap gap-2">
        <Pill label="Latency" value={formatLatency(trace.latencyMs)} />
        <Pill label="Prompt tokens" value={formatCount(trace.promptTokens)} />
        <Pill label="Completion tokens" value={formatCount(trace.completionTokens)} />
        <Pill label="Cost" value={formatCost(trace.costUsd)} />
      </dl>

      {trace.error && (
        <section className="rounded-md border border-danger/40 p-3 text-sm">
          <h3 className="font-mono text-xs text-danger">{trace.error.code}</h3>
          <p className="mt-1 break-words">{trace.error.message}</p>
        </section>
      )}
      {trace.systemPrompt && <TextBlock title="System prompt">{trace.systemPrompt}</TextBlock>}
      <TextBlock title="User prompt">{trace.userPrompt}</TextBlock>
      {trace.response !== null && <TextBlock title="Response">{trace.response}</TextBlock>}

      <section className="flex flex-col gap-2">
        <h3 className="text-xs font-medium text-muted">Metadata</h3>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm">
          {Object.entries({
            provider: trace.provider,
            started_at: formatDateTime(trace.startedAt),
            ...trace.metadata,
          }).map(([name, value]) => (
            <div key={name} className="contents">
              <dt className="text-muted">{name}</dt>
              <dd className="font-mono text-[13px] break-all">{String(value)}</dd>
            </div>
          ))}
        </dl>
      </section>
    </article>
  );
}
