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

const { shape } = traceSchema;

/** What an SDK sends. The server generates the id and fills in status, startedAt and costUsd when absent. */
export const ingestTracePayloadSchema = traceSchema
  .omit({ id: true })
  .extend({
    model: shape.model.min(1),
    provider: shape.provider.min(1),
    status: shape.status.optional(),
    // Stored traces only allow UTC, so offsets are converted here.
    startedAt: z.iso
      .datetime({ offset: true })
      .transform((value) => new Date(value).toISOString())
      .optional(),
    costUsd: shape.costUsd.optional(),
    promptTokens: shape.promptTokens.default(0),
    completionTokens: shape.completionTokens.default(0),
    systemPrompt: shape.systemPrompt.default(null),
    response: shape.response.default(null),
    error: shape.error.default(null),
    metadata: shape.metadata.default({}),
  })
  .refine(({ status, error }) => status === undefined || (status === "error") === (error !== null), {
    path: ["status"],
    message: 'Status must be "error" if and only if an error is given.',
  });

export const traceFiltersSchema = z.object({
  search: z.string().optional(),
  status: traceStatusSchema.optional(),
  model: z.string().optional(),
});

export type Trace = z.infer<typeof traceSchema>;
export type TraceStatus = z.infer<typeof traceStatusSchema>;
export type TraceFilters = z.infer<typeof traceFiltersSchema>;
/** Before validation: fields with a default are optional. */
export type IngestTracePayload = z.input<typeof ingestTracePayloadSchema>;
