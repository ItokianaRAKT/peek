import type { ModelInfo } from "./schemas/model.ts";

type ModelPrice = { input: number; output: number };

/** USD per million tokens, checked on the providers' official pages on 2026-12-25. */
export const MODEL_PRICING: Readonly<Record<string, ModelPrice>> = {
  "gemini-2.5-flash-lite": { input: 0.1, output: 0.4 },
  "gemini-3.5-flash-lite": { input: 0.3, output: 2.5 },
  // shortcut: price valid until 2026-12-31, set to 1.50/7.50 on 2027-01-01.
  "gemini-3.8-flash": { input: 0.75, output: 3.75 },
  "gemini-4-hydrogen": { input: 1.5, output: 7.5 },
  "openai/gpt-oss-120b": { input: 0.33, output: 0.71 },
  "openai/gpt-oss-20b": { input: 0.17, output: 0.36 },
  "gpt-4o": { input: 2.5, output: 10 },
  "gpt-4o-mini": { input: 0.15, output: 0.6 },
  "gpt-4.1": { input: 2, output: 8 },
  "gpt-4.1-mini": { input: 0.4, output: 1.6 },
  "gpt-6-luna": { input: 0.1, output: 0.5 },
  "gpt-6.1-terra": { input: 1, output: 5 },
  "gpt-6.2-sol": { input: 2, output: 10 },
  "gpt-6.3-astra": { input: 8, output: 40 },
};

function providerOf(model: string): ModelInfo["provider"] {
  if (model.startsWith("gemini-")) return "google";
  return model.startsWith("openai/gpt-oss-") ? "groq" : "openai";
}

/** The priced models, for when a provider's own list is not available. */
export const FALLBACK_MODELS: readonly ModelInfo[] = Object.keys(MODEL_PRICING).map((id) => ({
  id,
  name: id,
  provider: providerOf(id),
  pricingKnown: true,
}));

/** Dated snapshots (`gpt-4o-mini-2024-07-18`) use their base model's price. */
function findPrice(model: string): ModelPrice | undefined {
  const name = model.replace(/-\d{4}-\d{2}-\d{2}$/, "");
  return Object.hasOwn(MODEL_PRICING, name) ? MODEL_PRICING[name] : undefined;
}

export const isPricingKnown = (model: string) => findPrice(model) !== undefined;

/** Cost in USD. Returns 0 for an unknown model, because `Trace.costUsd` must be a number. */
export function calculateCost(model: string, promptTokens: number, completionTokens: number): number {
  const { input, output } = findPrice(model) ?? { input: 0, output: 0 };
  return (promptTokens * input + completionTokens * output) / 1_000_000;
}
