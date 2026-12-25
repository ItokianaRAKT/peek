import { z } from "zod";

export const statsRangeSchema = z.enum(["7d", "30d"]);

const rateSchema = z.number().min(0).max(1);

export const modelBreakdownSchema = z.object({
  model: z.string(),
  requests: z.int().nonnegative(),
  avgLatencyMs: z.number().nonnegative(),
  totalTokens: z.int().nonnegative(),
  costUsd: z.number().nonnegative(),
  errorRate: rateSchema,
});

export const statsSummarySchema = z.object({
  totalRequests: z.int().nonnegative(),
  avgLatencyMs: z.number().nonnegative(),
  totalCostUsd: z.number().nonnegative(),
  errorRate: rateSchema,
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
      message: z.string(),
      occurredAt: z.iso.datetime(),
    }),
  ),
});

export type StatsRange = z.infer<typeof statsRangeSchema>;
export type ModelBreakdown = z.infer<typeof modelBreakdownSchema>;
export type StatsSummary = z.infer<typeof statsSummarySchema>;
