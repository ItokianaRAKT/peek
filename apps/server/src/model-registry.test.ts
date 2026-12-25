import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { FALLBACK_MODELS } from "@peek/shared";
import { createModelRegistry } from "./model-registry.ts";
import { stubModelLists } from "./test-utils.ts";

const KEYS = ["GEMINI_API_KEY", "GROQ_API_KEY", "OPENAI_API_KEY"];
const SECRET = "test-secret";
const MINUTE = 60_000;

const fallback = (provider: string) => FALLBACK_MODELS.filter((model) => model.provider === provider);

beforeEach(() => {
  // Never the developer's own keys.
  for (const key of KEYS) process.env[key] = SECRET;
});
afterEach(() => {
  mock.timers.reset();
  mock.restoreAll();
});

test("keeps the chat models of each provider", async () => {
  const calls = stubModelLists({
    google: Response.json({
      models: [
        { name: "models/gemini-3.8-flash", displayName: "Gemini 3.8 Flash", supportedGenerationMethods: ["generateContent"] },
        { name: "models/gemma-9", supportedGenerationMethods: ["countTokens", "generateContent"] },
        { name: "models/embedding-1", displayName: "Embedding", supportedGenerationMethods: ["embedContent"] },
        { name: "models/unknown" },
      ],
    }),
    groq: ["qwen/qwen-9", "whisper-large-v3", "playai-tts", "canopylabs/orpheus-v1-english", "allam-9", { id: "old", active: false }],
    openai: [
      "gpt-4o-2024-08-06", "gpt-99", "o3", "o4-mini", "omni-moderation-latest", "text-embedding-3-small", "dall-e-3",
      "gpt-image-1", "gpt-audio", "gpt-realtime", "gpt-4o-transcribe", "gpt-4o-mini-tts", "gpt-3.5-turbo-instruct",
      "gpt-5-codex", "o3-deep-research", "o3-pro", "o1-pro-2025-03-19",
    ],
  });
  assert.deepEqual(await createModelRegistry().list(), [
    { id: "gemini-3.8-flash", name: "Gemini 3.8 Flash", provider: "google", pricingKnown: true },
    { id: "gemma-9", name: "gemma-9", provider: "google", pricingKnown: false },
    { id: "allam-9", name: "allam-9", provider: "groq", pricingKnown: false },
    { id: "qwen/qwen-9", name: "qwen/qwen-9", provider: "groq", pricingKnown: false },
    { id: "gpt-4o-2024-08-06", name: "gpt-4o-2024-08-06", provider: "openai", pricingKnown: true },
    { id: "gpt-99", name: "gpt-99", provider: "openai", pricingKnown: false },
    { id: "o3", name: "o3", provider: "openai", pricingKnown: false },
    { id: "o4-mini", name: "o4-mini", provider: "openai", pricingKnown: false },
  ]);
  assert.deepEqual(calls.map(({ url }) => url), [
    "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000",
    "https://api.groq.com/openai/v1/models",
    "https://api.openai.com/v1/models",
  ]);
  assert.equal(calls[0].headers.get("x-goog-api-key"), SECRET);
  for (const { headers } of calls.slice(1)) assert.equal(headers.get("authorization"), `Bearer ${SECRET}`);
});

test("the list is cached for one hour", async () => {
  mock.timers.enable({ apis: ["Date"] });
  const calls = stubModelLists();
  const { list } = createModelRegistry();
  const models = await list();
  mock.timers.tick(60 * MINUTE - 1);
  assert.deepEqual(await list(), models);
  assert.equal(calls.length, 3);
  mock.timers.tick(1);
  await list();
  assert.equal(calls.length, 6);
});

test("a refresh ignores the cache and replaces it", async () => {
  stubModelLists({ groq: ["old/model"] });
  const { list, refresh } = createModelRegistry();
  await list();
  stubModelLists({ groq: ["new/model"] });
  const models = await refresh();
  assert.ok(models.some(({ id }) => id === "new/model") && !models.some(({ id }) => id === "old/model"));
  assert.deepEqual(await list(), models);
});

test("concurrent callers share one load", async () => {
  const calls = stubModelLists();
  const { list, refresh } = createModelRegistry();
  const [first, ...others] = await Promise.all([list(), list(), refresh()]);
  for (const models of others) assert.equal(models, first);
  assert.equal(calls.length, 3);
});

test("a failing provider falls back alone, and is asked again after a minute", async () => {
  const log = mock.method(console, "error", () => {});
  mock.timers.enable({ apis: ["Date"] });
  const failures = [
    () => new Response(SECRET, { status: 401 }),
    () => new Response(`<html>${SECRET}`),
    () => Response.json({ detail: SECRET }),
    () => Response.json({ data: [] }),
    () => new TypeError(`"Bearer ${SECRET}" is an invalid header value`),
    () => new DOMException(SECRET, "TimeoutError"),
  ];
  for (const fail of failures) {
    const calls = stubModelLists({ groq: fail() });
    const { list } = createModelRegistry();
    const models = await list();
    assert.deepEqual(models.filter(({ provider }) => provider === "groq"), fallback("groq"));
    assert.ok(models.some(({ id }) => id === "gemma-9") && models.some(({ id }) => id === "gpt-99"));
    assert.ok(!JSON.stringify(models).includes(SECRET));

    mock.timers.tick(MINUTE - 1);
    await list();
    assert.equal(calls.length, 3);
    stubModelLists({ groq: ["qwen/qwen-9"] });
    mock.timers.tick(1);
    assert.ok((await list()).some(({ id }) => id === "qwen/qwen-9"));
  }
  assert.equal(log.mock.callCount(), 0);
});

test("offline, the list is the static one", async () => {
  stubModelLists({ google: new TypeError(), groq: new TypeError(), openai: new TypeError() });
  assert.deepEqual(await createModelRegistry().list(), FALLBACK_MODELS);
});

test("a provider without a key is not called", async () => {
  for (const key of KEYS) process.env[key] = "";
  const calls = stubModelLists();
  const { refresh } = createModelRegistry();
  assert.deepEqual(await refresh(), FALLBACK_MODELS);
  assert.equal(calls.length, 0);

  // Keys are read at each load.
  process.env.GROQ_API_KEY = SECRET;
  assert.ok((await refresh()).some(({ id }) => id === "qwen/qwen-9"));
  assert.equal(calls.length, 1);
});
