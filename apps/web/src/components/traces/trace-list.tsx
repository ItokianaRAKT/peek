import Link from "next/link";
import { formatCost, formatCount, formatDateTime, formatLatency } from "@/lib/format";
import type { Trace } from "@peek/shared";
import { StatusDot } from "./status-dot";

// shortcut: renders every trace returned, add paging to GET /api/traces past about 1,000 rows
export function TraceList({ traces, selectedId }: { traces: Trace[]; selectedId: string | undefined }) {
  return (
    <ul>
      {traces.map((trace) => {
        const selected = trace.id === selectedId;
        return (
          <li key={trace.id} className="border-b border-border">
            <Link
              href={`/traces?trace=${encodeURIComponent(trace.id)}`}
              replace
              scroll={false}
              prefetch={false}
              aria-current={selected ? "true" : undefined}
              className={`flex gap-3 border-l-3 py-3 pr-4 pl-3 -outline-offset-2 ${
                selected ? "border-muted bg-raised" : "border-transparent hover:bg-surface"
              }`}
            >
              <StatusDot status={trace.status} className="mt-1.5" />
              <span className="flex min-w-0 flex-1 flex-col gap-1 text-xs text-muted">
                <span className="truncate text-sm font-medium text-foreground">{trace.model}</span>
                <time dateTime={trace.startedAt}>{formatDateTime(trace.startedAt)}</time>
                <span className="truncate">{trace.userPrompt}</span>
              </span>
              <span className="flex max-w-1/2 shrink-0 flex-col items-end gap-1 text-xs text-muted tabular-nums">
                <span className="text-sm font-medium text-foreground">{formatLatency(trace.latencyMs)}</span>
                <span className="max-w-full truncate">{trace.error?.code ?? `${formatCount(trace.promptTokens + trace.completionTokens)} tokens`}</span>
                <span>{formatCost(trace.costUsd)}</span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
