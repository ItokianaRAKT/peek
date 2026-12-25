import { z } from "zod";
import { apiErrorSchema } from "./api-error.ts";

export const statsRangeSchema = z.enum(["7d", "30d"]);

export const modelBreakdownSchema = z.object({
  model: z.string(),
  requests: z.int().nonnegative(),
  avgLatencyMs: z.number().nonnegative(),
  costUsd: z.number().nonnegative(),
});

export const statsSummarySchema = z.object({
  totalRequests: z.int().nonnegative(),
  failedRequests: z.int().nonnegative(),
  totalTokens: z.int().nonnegative(),
  totalCostUsd: z.number().nonnegative(),
  avgLatencyMs: z.number().nonnegative(),
  p50LatencyMs: z.number().nonnegative(),
  p95LatencyMs: z.number().nonnegative(),
  /** Same figures for the period of equal length just before, null when it has no request. */
  previous: z
    .object({
      totalRequests: z.int().positive(),
      totalCostUsd: z.number().nonnegative(),
      avgLatencyMs: z.number().nonnegative(),
    })
    .nullable(),
  models: z.array(modelBreakdownSchema),
  /** Last 7 UTC days, oldest first, whatever the requested range. */
  activity: z.array(
    z.object({
      date: z.iso.date(),
      requests: z.int().nonnegative(),
      errors: z.int().nonnegative(),
    }),
  ),
  recentErrors: z.array(
    z.object({
      traceId: z.string(),
      model: z.string(),
      error: apiErrorSchema,
      occurredAt: z.iso.datetime(),
    }),
  ),
});

export type StatsRange = z.infer<typeof statsRangeSchema>;
export type ModelBreakdown = z.infer<typeof modelBreakdownSchema>;
export type StatsSummary = z.infer<typeof statsSummarySchema>;
