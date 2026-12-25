import { z } from "zod";
import { env } from "../env.ts";
import {
  arenaComparisonResultSchema,
  arenaVoteSchema,
  healthSchema,
  modelInfoSchema,
  projectSchema,
  statsSummarySchema,
  traceSchema,
  type ArenaComparisonResult,
  type ArenaRunRequest,
  type ArenaVote,
  type Health,
  type ModelInfo,
  type Project,
  type StatsRange,
  type StatsSummary,
  type Trace,
  type TraceFilters,
} from "@peek/shared";
import { fetchApi } from "./client.ts";

const mocksEnabled = env.NEXT_PUBLIC_USE_MOCKS;

// Two model calls run behind this endpoint, so it needs far more than the default.
const ARENA_TIMEOUT_MS = 120_000;

// Loaded on demand so the mock data stays out of the bundle when it is not used.
const mocks = () => import("../mocks/handlers.ts");

export async function getHealth(signal?: AbortSignal): Promise<Health> {
  return fetchApi("/api/health", healthSchema, { signal, timeoutMs: 3_000 });
}

export async function getProjects(signal?: AbortSignal): Promise<Project[]> {
  if (mocksEnabled) return (await mocks()).getProjects();
  return fetchApi("/api/projects", z.array(projectSchema), { signal });
}

export async function getTraces(
  projectId: string,
  filters: TraceFilters = {},
  signal?: AbortSignal,
): Promise<Trace[]> {
  if (mocksEnabled) return (await mocks()).getTraces(projectId, filters);
  return fetchApi("/api/traces", z.array(traceSchema), { query: { projectId, ...filters }, signal });
}

export async function getTraceById(id: string, signal?: AbortSignal): Promise<Trace> {
  if (mocksEnabled) return (await mocks()).getTraceById(id);
  return fetchApi(`/api/traces/${encodeURIComponent(id)}`, traceSchema, { signal });
}

export async function getModels(signal?: AbortSignal): Promise<ModelInfo[]> {
  if (mocksEnabled) return (await mocks()).getModels();
  return fetchApi("/api/models", z.array(modelInfoSchema), { signal });
}

/** Asks the providers again instead of reading the server's cache. */
export async function refreshModels(): Promise<ModelInfo[]> {
  if (mocksEnabled) return (await mocks()).getModels();
  // The server refuses a write without the JSON content type, which only comes with a body.
  return fetchApi("/api/models/refresh", z.array(modelInfoSchema), { method: "POST", body: {} });
}

export async function runArenaComparison(payload: ArenaRunRequest): Promise<ArenaComparisonResult> {
  if (mocksEnabled) return (await mocks()).runArenaComparison(payload);
  return fetchApi("/api/arena/compare", arenaComparisonResultSchema, {
    method: "POST",
    body: payload,
    timeoutMs: ARENA_TIMEOUT_MS,
  });
}

export async function voteArenaWinner(runId: string, modelId: string): Promise<ArenaVote> {
  if (mocksEnabled) return (await mocks()).voteArenaWinner(runId, modelId);
  return fetchApi("/api/arena/vote", arenaVoteSchema, { method: "POST", body: { runId, modelId } });
}

export async function getStats(
  projectId: string,
  range: StatsRange,
  signal?: AbortSignal,
): Promise<StatsSummary> {
  if (mocksEnabled) return (await mocks()).getStats(projectId, range);
  return fetchApi("/api/stats", statsSummarySchema, { query: { projectId, range }, signal });
}
