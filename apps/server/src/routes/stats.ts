import { statsRangeSchema, traceSchema, type StatsSummary } from "@peek/shared";
import { and, desc, eq, gte, lt } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import type { Db } from "../db/client.ts";
import { traces } from "../db/schema.ts";
import { parseQuery } from "../validation.ts";

const DAY_MS = 86_400_000;

const statsQuerySchema = z.object({ projectId: traceSchema.shape.projectId, range: statsRangeSchema });

const utcDay = (time: number) => new Date(time).toISOString().slice(0, 10);

function summarize(rows: { costUsd: number; latencyMs: number }[]) {
  return {
    totalRequests: rows.length,
    totalCostUsd: rows.reduce((total, row) => total + row.costUsd, 0),
    avgLatencyMs: rows.length ? rows.reduce((total, row) => total + row.latencyMs, 0) / rows.length : 0,
  };
}

/** Nearest-rank percentile. */
function percentile(sorted: number[], rank: number) {
  return sorted[Math.max(0, Math.ceil(sorted.length * rank) - 1)] ?? 0;
}

export function statsRoutes(db: Db) {
  const routes = new Hono();

  // shortcut: aggregates up to 60 days of rows in memory, move the sums to SQL when a project makes this slow.
  routes.get("/stats", (c) => {
    const { projectId, range } = parseQuery(c, statsQuerySchema);
    const now = Date.now();
    const days = range === "7d" ? 7 : 30;
    const firstDay = utcDay(now - (days - 1) * DAY_MS);
    const { id, model, startedAt, latencyMs, promptTokens, completionTokens, costUsd, error } = traces;
    const rows = db
      .select({ id, model, startedAt, latencyMs, promptTokens, completionTokens, costUsd, error })
      .from(traces)
      .where(
        and(
          eq(traces.projectId, projectId),
          gte(startedAt, utcDay(now - (2 * days - 1) * DAY_MS)),
          // A trace dated after today is in no period, so the totals and the activity agree.
          lt(startedAt, utcDay(now + DAY_MS)),
        ),
      )
      .orderBy(desc(startedAt), desc(id))
      .all();
    const current = rows.filter((row) => row.startedAt >= firstDay);
    const previous = rows.filter((row) => row.startedAt < firstDay);
    const failed = current.filter((row) => row.error !== null);
    const latencies = current.map((row) => row.latencyMs).sort((a, b) => a - b);

    return c.json<StatsSummary>({
      ...summarize(current),
      failedRequests: failed.length,
      totalTokens: current.reduce((total, row) => total + row.promptTokens + row.completionTokens, 0),
      p50LatencyMs: percentile(latencies, 0.5),
      p95LatencyMs: percentile(latencies, 0.95),
      previous: previous.length ? summarize(previous) : null,
      models: [...Map.groupBy(current, (row) => row.model)]
        .map(([model, group]) => {
          const { totalRequests: requests, totalCostUsd: costUsd, avgLatencyMs } = summarize(group);
          return { model, requests, costUsd, avgLatencyMs };
        })
        .sort((a, b) => b.requests - a.requests || (a.model < b.model ? -1 : 1)),
      activity: Array.from({ length: 7 }, (_, index) => {
        const date = utcDay(now - (6 - index) * DAY_MS);
        const day = current.filter((row) => row.startedAt.startsWith(date));
        return { date, requests: day.length, errors: day.filter((row) => row.error !== null).length };
      }),
      recentErrors: failed.slice(0, 5).flatMap(({ id, model, startedAt, error }) =>
        error ? [{ traceId: id, model, error, occurredAt: startedAt }] : [],
      ),
    });
  });

  return routes;
}
