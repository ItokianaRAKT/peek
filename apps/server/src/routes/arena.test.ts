import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { arenaComparisonResultSchema, calculateCost, type ArenaRunRequest } from "@peek/shared";
import { createApp } from "../app.ts";
import { createDb } from "../db/client.ts";
import { arenaRuns, arenaVotes, projects, traces } from "../db/schema.ts";
import { assertError, jsonPost, stubModelLists } from "../test-utils.ts";

const KEYS = ["GEMINI_API_KEY", "GROQ_API_KEY", "OPENAI_API_KEY"];
const SECRET = "test-secret";

type Call = { url: string; headers: Headers; body: unknown };

/** Replaces the network. `answer` gets the URL of each call. */
function stubFetch(answer: (url: string) => Response | Promise<Response>) {
  const calls: Call[] = [];
  mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, headers: new Headers(init.headers), body: JSON.parse(String(init.body)) });
    return answer(url);
  });
  return calls;
}

const chat = (content: string | null) =>
  Response.json({
    choices: [{ message: { role: "assistant", content }, finish_reason: "stop" }],
    usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 },
  });

function setup() {
  const db = createDb(":memory:");
  const app = createApp(db);
  const compare = async (models: ArenaRunRequest["models"], systemPrompt: string | null = null) => {
    const body = { projectId: "shop", systemPrompt, prompt: "Hello", models };
    const response = await app.request("/api/arena/compare", jsonPost(body));
    assert.equal(response.status, 200);
    return arenaComparisonResultSchema.parse(await response.json());
  };
  return { db, app, compare };
}

beforeEach(() => {
  // Never the developer's own keys.
  for (const key of KEYS) process.env[key] = SECRET;
  stubFetch((url) => assert.fail(`Unexpected call to ${url}`));
});
afterEach(() => mock.restoreAll());

test("calls Google and Groq in their own format, and stores the run", async () => {
  const { db, compare } = setup();
  const calls = stubFetch((url) =>
    url.includes("googleapis")
      ? Response.json({
          candidates: [
            { content: { parts: [{ text: "hidden", thought: true }, { text: '{"a":' }, { text: "1}" }] }, finishReason: "STOP" },
          ],
          usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, thoughtsTokenCount: 7 },
        })
      : chat("Hi"),
  );
  const { runId, results } = await compare(["gemini-3.8-flash", "openai/gpt-oss-120b"], "Be brief.");

  const [gemini, groq] = calls;
  assert.equal(gemini.url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent");
  assert.equal(gemini.headers.get("x-goog-api-key"), SECRET);
  assert.deepEqual(gemini.body, {
    contents: [{ role: "user", parts: [{ text: "Hello" }] }],
    systemInstruction: { parts: [{ text: "Be brief." }] },
  });
  assert.equal(groq.url, "https://api.groq.com/openai/v1/chat/completions");
  assert.equal(groq.headers.get("authorization"), `Bearer ${SECRET}`);
  assert.deepEqual(groq.body, {
    model: "openai/gpt-oss-120b",
    messages: [{ role: "system", content: "Be brief." }, { role: "user", content: "Hello" }],
  });

  assert.match(runId, /^run_[0-9a-f-]{36}$/);
  assert.deepEqual(results, [
    {
      modelId: "gemini-3.8-flash",
      response: '{"a":1}',
      error: null,
      latencyMs: results[0].latencyMs,
      costUsd: calculateCost("gemini-3.8-flash", 10, 12),
      promptTokens: 10,
      completionTokens: 12,
      validJson: true,
    },
    {
      modelId: "openai/gpt-oss-120b",
      response: "Hi",
      error: null,
      latencyMs: results[1].latencyMs,
      costUsd: calculateCost("openai/gpt-oss-120b", 100, 20),
      promptTokens: 100,
      completionTokens: 20,
      validJson: false,
    },
  ]);
  const [run] = db.select().from(arenaRuns).all();
  assert.deepEqual(run, { id: runId, projectId: "shop", systemPrompt: "Be brief.", prompt: "Hello", results, createdAt: run.createdAt });
  assert.deepEqual(db.select().from(projects).all().map(({ id }) => id), ["shop"]);
  assert.equal(db.select().from(traces).all().length, 0);
});

test("gpt-* goes to OpenAI and openai/gpt-oss-* to Groq", async () => {
  const calls = stubFetch(() => chat("Hi"));
  await setup().compare(["gpt-4o-mini", "openai/gpt-oss-20b"]);
  assert.deepEqual(calls.map(({ url, body }) => [url, body]), [
    ["https://api.openai.com/v1/chat/completions", { model: "gpt-4o-mini", messages: [{ role: "user", content: "Hello" }] }],
    ["https://api.groq.com/openai/v1/chat/completions", { model: "openai/gpt-oss-20b", messages: [{ role: "user", content: "Hello" }] }],
  ]);
});

test("a model without a known prefix goes to the provider that lists it, and an o* model to OpenAI", async () => {
  const calls = stubModelLists({}, (url) =>
    url.includes("googleapis")
      ? Response.json({
          candidates: [{ content: { parts: [{ text: "Hi" }] } }],
          usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 },
        })
      : chat("Hi"),
  );
  const { compare } = setup();
  const { results } = await compare(["gemma-9", "qwen/qwen-9"]);
  assert.deepEqual(results.map(({ response, costUsd }) => [response, costUsd]), [["Hi", 0], ["Hi", 0]]);
  // One load of the three lists for both models.
  assert.equal(calls.length, 5);
  assert.deepEqual(calls.slice(3).map(({ url }) => url).sort(), [
    "https://api.groq.com/openai/v1/chat/completions",
    "https://generativelanguage.googleapis.com/v1beta/models/gemma-9:generateContent",
  ]);

  const direct = stubFetch(() => chat("Hi"));
  await setup().compare(["o3", "o4-mini"]);
  assert.deepEqual(direct.map(({ url }) => url), Array(2).fill("https://api.openai.com/v1/chat/completions"));
});

test("loading the list of models does not count as the model's latency", async () => {
  stubModelLists({}, () => chat("Hi"));
  const lists = globalThis.fetch;
  mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    if (url.endsWith("/models")) await new Promise((resolve) => setTimeout(resolve, 300));
    return lists(url, init);
  });
  const { results } = await setup().compare(["qwen/qwen-9", "gpt-4o"]);
  assert.equal(results[0].response, "Hi");
  assert.ok(results[0].latencyMs < 200);
});

test("a failing model gets a readable error without secrets, and the other still answers", async () => {
  const failures: [() => Response | Promise<Response>, RegExp][] = [
    [() => new Response(`Incorrect API key: ${SECRET}`, { status: 401 }), /refused the API key.*OPENAI_API_KEY/],
    [() => new Response(SECRET, { status: 429 }), /rate limit/],
    [() => new Response(SECRET, { status: 500 }), /HTTP 500/],
    [() => new Response(SECRET, { status: 503 }), /overloaded.*gpt-4o-mini/],
    [() => new Response(`<html>${SECRET}`), /cannot read/],
    [() => Response.json({ detail: SECRET }), /cannot read/],
    [() => chat(null), /no text \(stop\)/],
    [() => Promise.reject(new DOMException(SECRET, "TimeoutError")), /did not answer within 60 s/],
    [() => Promise.reject(new TypeError(`"Bearer ${SECRET}" is an invalid header value`)), /failed/],
  ];
  const { compare } = setup();
  for (const [fail, expected] of failures) {
    stubFetch((url) => (url.includes("openai.com") ? fail() : chat("Hi")));
    const { results } = await compare(["gpt-4o-mini", "openai/gpt-oss-120b"]);
    assert.equal(results[0].response, null);
    assert.match(results[0].error ?? "", expected);
    assert.ok(!JSON.stringify(results).includes(SECRET));
    assert.equal(results[1].response, "Hi");
  }
});

test("a blocked Gemini prompt is an error that gives the reason", async () => {
  stubFetch((url) =>
    url.includes("googleapis")
      ? Response.json({ promptFeedback: { blockReason: "SAFETY" }, usageMetadata: { promptTokenCount: 10 } })
      : chat("Hi"),
  );
  const { results } = await setup().compare(["gemini-3.8-flash", "gpt-4o"]);
  assert.equal(results[0].error, "Google returned no text (SAFETY).");
});

test("without a key the answer is simulated and says so; an unknown provider is an error", async () => {
  process.env.GROQ_API_KEY = "";
  const timer = mock.method(globalThis, "setTimeout", (run: () => void) => setImmediate(run));
  const { results } = await setup().compare(["openai/gpt-oss-120b", "mystery-1"]);
  assert.match(results[0].response ?? "", /^\[Simulated answer\].*GROQ_API_KEY/);
  assert.ok(results[0].promptTokens > 0 && results[0].completionTokens > 0 && results[0].costUsd > 0);
  assert.ok(Number(timer.mock.calls[0].arguments[1]) > 200);
  assert.equal(results[1].response, null);
  assert.match(results[1].error ?? "", /mystery-1/);
});

test("an invalid comparison calls no model and stores nothing", async () => {
  const { db, app } = setup();
  const body = { projectId: "shop", systemPrompt: null, prompt: " ", models: ["gpt-4o", "gpt-4o-mini"] };
  await assertError(await app.request("/api/arena/compare", jsonPost(body)), 400, "VALIDATION_ERROR");
  assert.equal(db.select().from(projects).all().length, 0);
});

test("one vote per run, for one of its models", async () => {
  stubFetch(() => chat("Hi"));
  const { db, app, compare } = setup();
  const { runId } = await compare(["gpt-4o", "gpt-4o-mini"]);
  const vote = (body: object) => app.request("/api/arena/vote", jsonPost(body));
  for (const modelId of ["gpt-4o", "gpt-4o-mini"]) {
    const response = await vote({ runId, modelId });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { runId, modelId });
  }
  await assertError(await vote({ runId: "run_nope", modelId: "gpt-4o" }), 404, "NOT_FOUND");
  await assertError(await vote({ runId, modelId: "gpt-4.1" }), 400, "VALIDATION_ERROR");
  await assertError(await vote({ runId }), 400, "VALIDATION_ERROR");
  assert.deepEqual(db.select().from(arenaVotes).all().map(({ modelId }) => modelId), ["gpt-4o-mini"]);
});
