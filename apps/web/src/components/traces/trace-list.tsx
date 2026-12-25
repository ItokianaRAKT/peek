import Link from "next/link";
import { formatCost, formatCount, formatDateTime, formatLatency } from "@/lib/format";
import type { Trace } from "@/lib/schemas/trace";
import { StatusBadge } from "./status-badge";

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
              className={`flex flex-col gap-1.5 px-4 py-3 -outline-offset-2 ${selected ? "bg-raised" : "hover:bg-surface"}`}
            >
              <span className="flex items-center justify-between gap-3">
                <span className="truncate text-sm font-medium">{trace.model}</span>
                <StatusBadge status={trace.status} />
              </span>
              <span className="truncate text-sm text-muted">{trace.userPrompt}</span>
              <span className="flex flex-wrap gap-x-3 text-xs text-muted tabular-nums">
                <time dateTime={trace.startedAt}>{formatDateTime(trace.startedAt)}</time>
                <span>{formatLatency(trace.latencyMs)}</span>
                <span>{formatCount(trace.promptTokens + trace.completionTokens)} tokens</span>
                <span>{formatCost(trace.costUsd)}</span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
