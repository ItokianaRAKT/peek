import { formatChange, formatCost, formatCount, formatLatency, formatPercent } from "@/lib/format";
import type { StatsRange, StatsSummary } from "@peek/shared";

export function KpiCards({ stats, range }: { stats: StatsSummary; range: StatsRange }) {
  const { previous, totalRequests } = stats;
  const days = range === "7d" ? 7 : 30;
  const succeeded = totalRequests - stats.failedRequests;

  return (
    <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Card label="Total Cost" value={formatCost(stats.totalCostUsd)} detail={`${formatCount(stats.totalTokens)} tokens consumed`}>
        <Change current={stats.totalCostUsd} previous={previous?.totalCostUsd} lowerIsBetter />
      </Card>
      <Card
        label="Avg Latency"
        value={formatLatency(stats.avgLatencyMs)}
        detail={`P95: ${formatLatency(stats.p95LatencyMs)} • P50: ${formatLatency(stats.p50LatencyMs)}`}
      >
        <Change current={stats.avgLatencyMs} previous={previous?.avgLatencyMs} lowerIsBetter />
      </Card>
      <Card
        label="Success Rate"
        value={formatPercent(succeeded / totalRequests)}
        detail={`${formatCount(succeeded)} successful calls`}
      >
        {formatCount(stats.failedRequests)} failed requests
      </Card>
      <Card
        label="Total Requests"
        value={formatCount(totalRequests)}
        detail={`Avg ${formatCount(Math.round((totalRequests / days) * 10) / 10)} requests / day`}
      >
        <Change current={totalRequests} previous={previous?.totalRequests} />
      </Card>
    </dl>
  );
}

function Card({
  label,
  value,
  detail,
  children,
}: {
  label: string;
  value: string;
  detail: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-border bg-surface p-4">
      <dt className="text-sm text-muted">{label}</dt>
      <dd>
        <p className="mt-1 text-3xl font-semibold">{value}</p>
        <p className="mt-1 text-sm text-muted">{detail}</p>
        <p className="mt-3 border-t border-border pt-3 text-xs text-muted">{children}</p>
      </dd>
    </div>
  );
}

function Change({
  current,
  previous,
  lowerIsBetter = false,
}: {
  current: number;
  previous: number | undefined;
  lowerIsBetter?: boolean;
}) {
  if (previous === undefined) return "No data for the previous period";
  // No percentage from zero, which is the cost of models without a known price.
  if (previous === 0) return current === 0 ? "Same as previous period" : "Up from 0 in the previous period";
  const better = lowerIsBetter ? current < previous : current > previous;
  return (
    <>
      <span className={better ? "text-accent" : "text-foreground"}>{formatChange(current, previous)}</span> vs previous
      period
    </>
  );
}
