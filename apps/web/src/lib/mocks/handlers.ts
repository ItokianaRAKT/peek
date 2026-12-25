import { ApiRequestError } from "../api/client.ts";
import {
  calculateCost,
  FALLBACK_MODELS,
  type ArenaComparisonResult,
  type ArenaModelResult,
  type ArenaRunRequest,
  type ArenaVote,
  type ModelInfo,
  type Project,
  type StatsRange,
  type StatsSummary,
  type Trace,
  type TraceFilters,
} from "@peek/shared";
import { countTokens, mockProjects, mockTraces, MODELS } from "./data.ts";
import { SCENARIOS } from "./scenarios.ts";

const DAY_MS = 86_400_000;
/** For the models that have no demo trace. */
const DEFAULT_SPEED = { baseLatencyMs: 400, msPerToken: 5 };

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const utcDay = (time: number) => new Date(time).toISOString().slice(0, 10);

export async function getProjects(): Promise<Project[]> {
  await wait(200);
  return mockProjects;
}

export async function getTraces(projectId: string, { search, status, model }: TraceFilters): Promise<Trace[]> {
  await wait(300);
  const needle = search?.toLowerCase();
  return mockTraces.filter(
    (trace) =>
      trace.projectId === projectId &&
      (!status || trace.status === status) &&
      (!model || trace.model === model) &&
      (!needle ||
        [trace.id, trace.model, trace.userPrompt, trace.response ?? ""].some((text) =>
          text.toLowerCase().includes(needle),
        )),
  );
}

export async function getTraceById(id: string): Promise<Trace> {
  await wait(150);
  const trace = mockTraces.find((candidate) => candidate.id === id);
  if (!trace) throw new ApiRequestError("not_found", "This trace does not exist.");
  return trace;
}

export async function getModels(): Promise<ModelInfo[]> {
  await wait(200);
  return [...FALLBACK_MODELS];
}

function isJson(text: string) {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

function answer(request: ArenaRunRequest, modelId: string, index: number): ArenaModelResult {
  const scenario = SCENARIOS.find(({ user }) => user.trim() === request.prompt.trim());
  const response =
    scenario?.responses[index] ??
    `Mock answer from ${modelId}. Connect a Peek server to compare real responses to this prompt.`;
  const { baseLatencyMs, msPerToken } = MODELS.find(({ id }) => id === modelId) ?? DEFAULT_SPEED;
  const promptTokens = countTokens((request.systemPrompt ?? "") + request.prompt);
  const completionTokens = countTokens(response);
  return {
    modelId,
    response,
    error: null,
    latencyMs: Math.round((baseLatencyMs + completionTokens * msPerToken) * (0.8 + Math.random() * 0.6)),
    costUsd: calculateCost(modelId, promptTokens, completionTokens),
    promptTokens,
    completionTokens,
    validJson: isJson(response),
  };
}

export async function runArenaComparison(request: ArenaRunRequest): Promise<ArenaComparisonResult> {
  const [first, second] = request.models;
  const results: ArenaComparisonResult["results"] = [answer(request, first, 0), answer(request, second, 1)];
  await wait(Math.max(results[0].latencyMs, results[1].latencyMs));
  return { runId: `run_${crypto.randomUUID()}`, results };
}

export async function voteArenaWinner(runId: string, modelId: string): Promise<ArenaVote> {
  await wait(200);
  return { runId, modelId };
}

function summarize(traces: Trace[]) {
  const sum = (value: (trace: Trace) => number) => traces.reduce((total, trace) => total + value(trace), 0);
  return {
    totalRequests: traces.length,
    totalCostUsd: sum((trace) => trace.costUsd),
    avgLatencyMs: traces.length ? sum((trace) => trace.latencyMs) / traces.length : 0,
  };
}

/** Nearest-rank percentile. */
function percentile(sorted: number[], rank: number) {
  return sorted[Math.max(0, Math.ceil(sorted.length * rank) - 1)] ?? 0;
}

export async function getStats(projectId: string, range: StatsRange): Promise<StatsSummary> {
  await wait(300);
  const now = Date.now();
  const days = range === "7d" ? 7 : 30;
  const firstDay = utcDay(now - (days - 1) * DAY_MS);
  const previousFirstDay = utcDay(now - (2 * days - 1) * DAY_MS);
  const dayOf = (trace: Trace) => trace.startedAt.slice(0, 10);
  const projectTraces = mockTraces.filter((trace) => trace.projectId === projectId);
  const traces = projectTraces.filter((trace) => dayOf(trace) >= firstDay);
  const previous = projectTraces.filter((trace) => dayOf(trace) >= previousFirstDay && dayOf(trace) < firstDay);
  const failed = traces.filter((trace) => trace.error !== null);
  const latencies = traces.map((trace) => trace.latencyMs).sort((a, b) => a - b);

  return {
    ...summarize(traces),
    failedRequests: failed.length,
    totalTokens: traces.reduce((total, trace) => total + trace.promptTokens + trace.completionTokens, 0),
    p50LatencyMs: percentile(latencies, 0.5),
    p95LatencyMs: percentile(latencies, 0.95),
    previous: previous.length ? summarize(previous) : null,
    models: [...Map.groupBy(traces, (trace) => trace.model)]
      .map(([model, group]) => {
        const { totalRequests: requests, totalCostUsd: costUsd, avgLatencyMs } = summarize(group);
        return { model, requests, costUsd, avgLatencyMs };
      })
      .sort((a, b) => b.requests - a.requests),
    activity: Array.from({ length: 7 }, (_, index) => {
      const date = utcDay(now - (6 - index) * DAY_MS);
      const day = projectTraces.filter((trace) => dayOf(trace) === date);
      return { date, requests: day.length, errors: day.filter((trace) => trace.error !== null).length };
    }),
    recentErrors: failed.slice(0, 5).flatMap(({ id, model, startedAt, error }) =>
      error ? [{ traceId: id, model, error, occurredAt: startedAt }] : [],
    ),
  };
}
