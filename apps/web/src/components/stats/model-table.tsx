import { formatCost, formatCount, formatLatency, formatPercent } from "@/lib/format";
import type { ModelBreakdown } from "@peek/shared";

export function ModelTable({ models }: { models: ModelBreakdown[] }) {
  const total = models.reduce((sum, row) => sum + row.requests, 0);

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm whitespace-nowrap">
        <thead className="bg-raised text-xs text-muted">
          <tr>
            {["Model", "Avg Latency", "Cost", "Requests", "Share"].map((column) => (
              <th key={column} scope="col" className="px-2 py-2 font-normal">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {models.map((row) => (
            <tr key={row.model} className="border-b border-border last:border-b-0">
              <th scope="row" title={row.model} className="max-w-48 truncate px-2 py-3 font-normal">
                {row.model}
              </th>
              <td className="px-2 py-3">{formatLatency(row.avgLatencyMs)}</td>
              <td className="px-2 py-3">{formatCost(row.costUsd)}</td>
              <td className="px-2 py-3">{formatCount(row.requests)}</td>
              <td className="px-2 py-3">
                <div className="flex items-center gap-2">
                  <span className="w-12">{formatPercent(row.requests / total)}</span>
                  <span aria-hidden className="h-1.5 w-12 overflow-hidden rounded-full bg-raised">
                    <span className="block h-full bg-muted" style={{ width: `${(row.requests / total) * 100}%` }} />
                  </span>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
