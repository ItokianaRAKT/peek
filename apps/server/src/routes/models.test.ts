import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { FALLBACK_MODELS, modelInfoSchema } from "@peek/shared";
import { createApp } from "../app.ts";
import { createDb } from "../db/client.ts";
import { assertError, jsonPost, stubModelLists } from "../test-utils.ts";

const KEYS = ["GEMINI_API_KEY", "GROQ_API_KEY", "OPENAI_API_KEY"];
const SECRET = "test-secret";

beforeEach(() => {
  // Never the developer's own keys.
  for (const key of KEYS) process.env[key] = SECRET;
});
afterEach(() => mock.restoreAll());

async function readModels(response: Response) {
  assert.equal(response.status, 200);
  const text = await response.text();
  assert.ok(!text.includes(SECRET));
  return modelInfoSchema.array().parse(JSON.parse(text));
}

test("lists the models from the cache, until a refresh", async () => {
  const app = createApp(createDb(":memory:"));
  const get = async () => readModels(await app.request("/api/models"));
  const calls = stubModelLists();
  const models = await get();
  assert.deepEqual(models, [
    { id: "gemma-9", name: "gemma-9", provider: "google", pricingKnown: false },
    { id: "qwen/qwen-9", name: "qwen/qwen-9", provider: "groq", pricingKnown: false },
    { id: "gpt-99", name: "gpt-99", provider: "openai", pricingKnown: false },
  ]);
  assert.deepEqual(await get(), models);
  assert.equal(calls.length, 3);

  stubModelLists({ groq: ["moonshotai/kimi-9"] });
  const refreshed = await readModels(await app.request("/api/models/refresh", jsonPost({})));
  assert.equal(refreshed[1].id, "moonshotai/kimi-9");
  assert.deepEqual(await get(), refreshed);
});

test("offline, the static list is served without leaking a key", async () => {
  const failure = new TypeError(`"Bearer ${SECRET}" is an invalid header value`);
  stubModelLists({ google: failure, groq: failure, openai: failure });
  const app = createApp(createDb(":memory:"));
  assert.deepEqual(await readModels(await app.request("/api/models")), FALLBACK_MODELS);
});

test("a refresh needs a JSON content type", async () => {
  const calls = stubModelLists();
  const app = createApp(createDb(":memory:"));
  await assertError(await app.request("/api/models/refresh", { method: "POST" }), 415, "UNSUPPORTED_MEDIA_TYPE");
  assert.equal(calls.length, 0);
});
