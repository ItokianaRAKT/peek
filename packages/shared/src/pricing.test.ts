import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateCost, FALLBACK_MODELS, isPricingKnown, MODEL_PRICING } from "./pricing.ts";
import { modelInfoSchema } from "./schemas/model.ts";

test("prices input and output tokens separately", () => {
  assert.equal(calculateCost("gpt-4o", 1_000_000, 0), 2.5);
  assert.equal(calculateCost("gpt-4o", 0, 1_000_000), 10);
  assert.equal(calculateCost("gpt-4o", 1000, 500), 0.0075);
});

test("dated snapshots use their base model's price", () => {
  assert.equal(calculateCost("gpt-4o-mini-2024-07-18", 1_000_000, 0), 0.15);
});

test("unknown models cost 0, including Object.prototype keys", () => {
  for (const model of ["unknown", "", "constructor", "__proto__"]) assert.equal(calculateCost(model, 1000, 1000), 0);
});

test("pricing is known for priced models and their snapshots only", () => {
  for (const model of ["gpt-4o", "gpt-4o-mini-2024-07-18"]) assert.equal(isPricingKnown(model), true);
  for (const model of ["unknown", "", "constructor", "__proto__"]) assert.equal(isPricingKnown(model), false);
});

test("the fallback list covers every priced model, with its provider", () => {
  assert.deepEqual(FALLBACK_MODELS.map(({ id }) => id), Object.keys(MODEL_PRICING));
  for (const model of FALLBACK_MODELS) assert.deepEqual(modelInfoSchema.parse(model), model);
  const provider = (id: string) => FALLBACK_MODELS.find((model) => model.id === id)?.provider;
  assert.equal(provider("gemini-3.8-flash"), "google");
  assert.equal(provider("openai/gpt-oss-20b"), "groq");
  assert.equal(provider("gpt-4o"), "openai");
});
