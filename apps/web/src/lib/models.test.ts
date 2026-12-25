import assert from "node:assert/strict";
import { test } from "node:test";
import type { ModelInfo } from "@peek/shared";
import { groupModels } from "./models.ts";

const model = (id: string, provider: ModelInfo["provider"]): ModelInfo => ({ id, name: id, provider, pricingKnown: true });

test("groups models in provider order and leaves out empty groups", () => {
  assert.deepEqual(groupModels([model("gpt-4o", "openai"), model("gemini-a", "google"), model("gemini-b", "google")], []), [
    { label: "Google", ids: ["gemini-a", "gemini-b"] },
    { label: "OpenAI", ids: ["gpt-4o"] },
  ]);
});

test("puts unlisted models in Other, without duplicates", () => {
  assert.deepEqual(groupModels([model("llama-a", "groq"), model("llama-a", "groq")], ["custom", "llama-a", "custom"]), [
    { label: "Groq", ids: ["llama-a"] },
    { label: "Other", ids: ["custom"] },
  ]);
});
