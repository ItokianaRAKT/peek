import { ApiRequestError } from "../api/client.ts";
import type { ArenaComparisonResult, ArenaModelResult, ArenaRunRequest, ArenaVote } from "../schemas/arena.ts";
import type { Project } from "../schemas/project.ts";
import type { StatsRange, StatsSummary } from "../schemas/stats.ts";
import type { Trace, TraceFilters } from "../schemas/trace.ts";
import { costOf, countTokens, mockProjects, mockTraces, MODELS } from "./data.ts";
import { SCENARIOS } from "./scenarios.ts";

const DAY_MS = 86_400_000;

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
  const model = MODELS.find(({ id }) => id === modelId);
  if (!model) throw new ApiRequestError("unknown_model", `Unknown model: ${modelId}.`);

  const promptTokens = countTokens((request.systemPrompt ?? "") + request.prompt);
  const completionTokens = countTokens(response);
  return {
    modelId,
    response,
    error: null,
    latencyMs: Math.round((model.baseLatencyMs + completionTokens * model.msPerToken) * (0.8 + Math.random() * 0.6)),
    costUsd: costOf(model, promptTokens, completionTokens),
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
  const count = traces.length;
  const sum = (value: (trace: Trace) => number) => traces.reduce((total, trace) => total + value(trace), 0);
  return {
    requests: count,
    avgLatencyMs: count ? sum((trace) => trace.latencyMs) / count : 0,
    totalTokens: sum((trace) => trace.promptTokens + trace.completionTokens),
    costUsd: sum((trace) => trace.costUsd),
    errorRate: count ? sum((trace) => (trace.status === "error" ? 1 : 0)) / count : 0,
  };
}

export async function getStats(projectId: string, range: StatsRange): Promise<StatsSummary> {
  await wait(300);
  const now = Date.now();
  const firstDay = utcDay(now - (range === "7d" ? 6 : 29) * DAY_MS);
  const projectTraces = mockTraces.filter((trace) => trace.projectId === projectId);
  const traces = projectTraces.filter((trace) => trace.startedAt.slice(0, 10) >= firstDay);
  const total = summarize(traces);

  return {
    totalRequests: total.requests,
    avgLatencyMs: total.avgLatencyMs,
    totalCostUsd: total.costUsd,
    errorRate: total.errorRate,
    models: [...Map.groupBy(traces, (trace) => trace.model)]
      .map(([model, group]) => ({ model, ...summarize(group) }))
      .sort((a, b) => b.requests - a.requests),
    activity: Array.from({ length: 7 }, (_, index) => {
      const date = utcDay(now - (6 - index) * DAY_MS);
      const day = projectTraces.filter((trace) => trace.startedAt.startsWith(date));
      return { date, requests: day.length, errors: day.filter((trace) => trace.status === "error").length };
    }),
    recentErrors: traces
      .filter((trace) => trace.status === "error")
      .slice(0, 5)
      .map((trace) => ({
        traceId: trace.id,
        model: trace.model,
        message: trace.error?.message ?? "Unknown error",
        occurredAt: trace.startedAt,
      })),
  };
}
