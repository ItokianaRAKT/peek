import { formatCount } from "@/lib/format";
import type { StatsSummary } from "@/lib/schemas/stats";

// Days are UTC calendar days, so they must not shift with the viewer's timezone.
const dayFormat = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" });

export function ActivityChart({ activity }: { activity: StatsSummary["activity"] }) {
  const max = Math.max(1, ...activity.map((day) => day.requests));
  // Percentages of the plot. 80% leaves room for the value above the highest point.
  const points = activity.map((day, index) => ({
    ...day,
    x: ((index + 0.5) / activity.length) * 100,
    y: (day.requests / max) * 80,
  }));
  const line = points
    .map(({ x, y }, index) => {
      const previous = points[index - 1];
      if (!previous) return `M${x} ${100 - y}`;
      const middle = (previous.x + x) / 2;
      return `C${middle} ${100 - previous.y} ${middle} ${100 - y} ${x} ${100 - y}`;
    })
    .join("");
  const area = `${line}V100H${points[0]?.x ?? 0}Z`;

  return (
    <div className="relative">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden className="absolute inset-x-0 top-0 h-44 w-full">
        {[20, 40, 60, 80, 100].map((y) => (
          <path key={y} d={`M0 ${y}H100`} className="stroke-border" vectorEffect="non-scaling-stroke" />
        ))}
        <path d={area} className="fill-accent/10" />
        <path d={line} fill="none" strokeWidth={2} className="stroke-accent" vectorEffect="non-scaling-stroke" />
      </svg>
      <ol className="relative flex">
        {points.map(({ date, requests, errors, y }) => (
          <li key={date} tabIndex={0} className="group min-w-0 flex-1 rounded text-center text-xs">
            <div className="relative h-44">
              <span
                className="absolute left-1/2 size-3 -translate-x-1/2 translate-y-1/2 rounded-full border-2 border-surface bg-accent group-hover:scale-125 group-focus-visible:scale-125"
                style={{ bottom: `${y}%` }}
              />
              <span className="absolute inset-x-0 mb-2.5 tabular-nums" style={{ bottom: `${y}%` }}>
                {formatCount(requests)}
                <span className="sr-only"> requests, </span>
              </span>
              <span className="pointer-events-none absolute bottom-2 left-1/2 z-10 -translate-x-1/2 rounded-md border border-border bg-raised px-2 py-1 whitespace-nowrap opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100">
                {formatCount(errors)} {errors === 1 ? "error" : "errors"}
              </span>
            </div>
            <time dateTime={date} className="mt-2 block text-muted">
              {dayFormat.format(new Date(date))}
            </time>
          </li>
        ))}
      </ol>
    </div>
  );
}
