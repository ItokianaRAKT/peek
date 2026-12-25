import Link from "next/link";
import { Icon } from "@/components/icons";
import { formatDateTime } from "@/lib/format";
import type { StatsSummary } from "@/lib/schemas/stats";

export function RecentErrors({ errors }: { errors: StatsSummary["recentErrors"] }) {
  if (errors.length === 0) return <p className="text-sm text-muted">No errors in this period.</p>;

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="bg-raised text-xs text-muted">
          <tr>
            {["Error", "Model", "Description", "Date"].map((column) => (
              <th key={column} scope="col" className="px-3 py-2 font-normal">
                {column}
              </th>
            ))}
            <th scope="col" className="px-3 py-2">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {errors.map(({ traceId, model, error, occurredAt }) => (
            <tr key={traceId} className="border-b border-border last:border-b-0">
              <td className="px-3 py-3 whitespace-nowrap">
                <span aria-hidden className="mr-2 inline-block size-2 rounded-full bg-danger" />
                {error.code}
              </td>
              <td className="px-3 py-3 whitespace-nowrap">{model}</td>
              <td className="min-w-60 px-3 py-3 break-words">{error.message}</td>
              <td className="px-3 py-3 whitespace-nowrap tabular-nums">
                <time dateTime={occurredAt}>{formatDateTime(occurredAt)}</time>
              </td>
              <td className="px-3 py-3">
                <Link
                  href={`/traces?trace=${encodeURIComponent(traceId)}`}
                  prefetch={false}
                  className="flex items-center justify-end gap-1.5 text-accent hover:underline"
                >
                  Inspect <Icon name="arrowRight" className="size-3.5" />
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
