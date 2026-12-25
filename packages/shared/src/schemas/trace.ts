import { z } from "zod";
import { apiErrorSchema } from "./api-error.ts";

export const traceStatusSchema = z.enum(["success", "error"]);

export const traceSchema = z.object({
  id: z.string().min(1),
  projectId: z.string().min(1),
  status: traceStatusSchema,
  model: z.string(),
  provider: z.string(),
  startedAt: z.iso.datetime(),
  latencyMs: z.number().nonnegative(),
  promptTokens: z.int().nonnegative(),
  completionTokens: z.int().nonnegative(),
  costUsd: z.number().nonnegative(),
  systemPrompt: z.string().nullable(),
  userPrompt: z.string(),
  /** Null when the call failed before producing an answer. */
  response: z.string().nullable(),
  error: apiErrorSchema.nullable(),
  metadata: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
});

export const traceFiltersSchema = z.object({
  search: z.string().optional(),
  status: traceStatusSchema.optional(),
  model: z.string().optional(),
});

export type Trace = z.infer<typeof traceSchema>;
export type TraceStatus = z.infer<typeof traceStatusSchema>;
export type TraceFilters = z.infer<typeof traceFiltersSchema>;
