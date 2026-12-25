import { z } from "zod";

export const arenaRunRequestSchema = z.object({
  projectId: z.string().min(1),
  systemPrompt: z.string().nullable(),
  prompt: z.string().trim().min(1),
  models: z.tuple([z.string(), z.string()]),
});

export const arenaModelResultSchema = z.object({
  modelId: z.string(),
  /** Null when this model failed; the other one can still succeed. */
  response: z.string().nullable(),
  error: z.string().nullable(),
  latencyMs: z.number().nonnegative(),
  costUsd: z.number().nonnegative(),
  promptTokens: z.int().nonnegative(),
  completionTokens: z.int().nonnegative(),
  validJson: z.boolean(),
});

export const arenaComparisonResultSchema = z.object({
  runId: z.string().min(1),
  results: z.tuple([arenaModelResultSchema, arenaModelResultSchema]),
});

export const arenaVoteSchema = z.object({
  runId: z.string().min(1),
  modelId: z.string().min(1),
});

export type ArenaRunRequest = z.infer<typeof arenaRunRequestSchema>;
export type ArenaModelResult = z.infer<typeof arenaModelResultSchema>;
export type ArenaComparisonResult = z.infer<typeof arenaComparisonResultSchema>;
export type ArenaVote = z.infer<typeof arenaVoteSchema>;
