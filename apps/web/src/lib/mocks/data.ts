import type { ApiError } from "../schemas/api-error.ts";
import type { Project } from "../schemas/project.ts";
import type { Trace } from "../schemas/trace.ts";
import { SCENARIOS } from "./scenarios.ts";

const DAY_MS = 86_400_000;

type MockModel = {
  id: string;
  provider: string;
  /** USD per million tokens. Illustrative values, not live pricing. */
  inputPrice: number;
  outputPrice: number;
  baseLatencyMs: number;
  msPerToken: number;
};

export const MODELS: MockModel[] = [
  { id: "gemini-2.5-flash", provider: "google", inputPrice: 0.3, outputPrice: 2.5, baseLatencyMs: 380, msPerToken: 4.5 },
  { id: "llama-3.3-70b", provider: "groq", inputPrice: 0.59, outputPrice: 0.79, baseLatencyMs: 210, msPerToken: 3.4 },
  { id: "gpt-4o-mini", provider: "openai", inputPrice: 0.15, outputPrice: 0.6, baseLatencyMs: 520, msPerToken: 9 },
];

const ERRORS: ApiError[] = [
  { code: "rate_limited", message: "429: rate limit reached for this model. Retry in 12 s." },
  { code: "timeout", message: "The provider did not answer within 30 s." },
  { code: "context_length_exceeded", message: "The prompt is longer than the model's context window." },
];

// The last project has no trace, to exercise the empty states.
const PROJECT_SEEDS = [
  { id: "support-copilot", name: "Support Copilot", traceCount: 140, models: MODELS },
  { id: "docs-search", name: "Docs Search", traceCount: 45, models: MODELS.slice(0, 2) },
  { id: "sandbox", name: "Sandbox", traceCount: 0, models: [] },
];

/** mulberry32: a small seeded generator, so every reload shows the same data. */
function createRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** Rough average of four characters per token. */
export const countTokens = (text: string) => Math.ceil(text.length / 4);

export const costOf = (model: MockModel, promptTokens: number, completionTokens: number) =>
  (promptTokens * model.inputPrice + completionTokens * model.outputPrice) / 1_000_000;

function createTraces(now: number): Trace[] {
  const random = createRandom(42);
  const pick = <T>(items: readonly T[]) => items[Math.floor(random() * items.length)];

  return PROJECT_SEEDS.flatMap((project) =>
    Array.from({ length: project.traceCount }, (_, index): Trace => {
      const model = pick(project.models);
      const scenario = pick(SCENARIOS);
      const error = random() < 0.08 ? pick(ERRORS) : null;
      const response = error ? null : pick(scenario.responses);
      const promptTokens = countTokens((scenario.system ?? "") + scenario.user);
      const completionTokens = response ? countTokens(response) : 0;
      const latencyMs =
        error?.code === "timeout"
          ? 30_000
          : (model.baseLatencyMs + completionTokens * model.msPerToken) * (0.8 + random() * 0.6);

      return {
        id: `tr_${project.id}_${String(index + 1).padStart(4, "0")}`,
        projectId: project.id,
        status: error ? "error" : "success",
        model: model.id,
        provider: model.provider,
        // Squaring the random value makes recent days busier than old ones.
        startedAt: new Date(now - random() ** 2 * 29 * DAY_MS).toISOString(),
        latencyMs: Math.round(latencyMs),
        promptTokens,
        completionTokens,
        costUsd: costOf(model, promptTokens, completionTokens),
        systemPrompt: scenario.system,
        userPrompt: scenario.user,
        response,
        error,
        metadata: {
          feature: scenario.feature,
          environment: random() < 0.7 ? "production" : "staging",
          temperature: pick([0, 0.2, 0.7]),
          stream: random() < 0.5,
        },
      };
    }),
  ).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export const mockProjects: Project[] = PROJECT_SEEDS.map(({ id, name, models }) => ({
  id,
  name,
  models: models.map((model) => model.id),
}));

export const mockTraces = createTraces(Date.now());
