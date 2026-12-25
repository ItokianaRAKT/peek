import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { calculateCost, MODEL_PRICING } from "@peek/shared";
import { createApp } from "../app.ts";
import { createDb } from "../db/client.ts";
import { projects, traces } from "../db/schema.ts";
import { jsonPost, stubModelLists } from "../test-utils.ts";

const GEMINI = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
const GROQ = "https://api.groq.com/openai/v1/chat/completions";
const OPENAI = "https://api.openai.com/v1/chat/completions";
const messages = [
  { role: "system", content: "Be brief." },
  { role: "user", content: "First question" },
  { role: "assistant", content: "First answer" },
  { role: "user", content: "Hello" },
];
const usage = { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 };

type Call = { url: string; headers: Headers; body: string; signal: AbortSignal };

/** Replaces the network. */
function stubFetch(answer: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const body = await new Response(init.body).text();
    const call = { url, headers: new Headers(init.headers), body, signal: init.signal! };
    calls.push(call);
    return answer(call);
  });
  return calls;
}

const chat = (message: object = { content: "Hi" }, extra: object = { usage }) =>
  Response.json({ choices: [{ index: 0, message, finish_reason: "stop" }], ...extra });

const event = (data: unknown) => `data: ${JSON.stringify(data)}\n\n`;
const delta = (delta: object) => event({ choices: [{ index: 0, delta }] });

/** Answers with one chunk per item. An `Error` breaks the stream. */
const sse = (...chunks: (string | Uint8Array | Error)[]) => {
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      const chunk = chunks.shift();
      if (chunk instanceof Error) controller.error(chunk);
      else if (chunk) controller.enqueue(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
      else controller.close();
    },
  });
  return new Response(body, { headers: { "content-type": "text/event-stream" } });
};

function setup() {
  const db = createDb(":memory:");
  const app = createApp(db);
  const send = (body: object = {}, headers: Record<string, string> = {}, signal?: AbortSignal) => {
    const init = jsonPost({ model: "gpt-4o-mini", messages, ...body });
    return app.request("/v1/chat/completions", { ...init, headers: { ...init.headers, ...headers }, signal });
  };
  /** Every recorded trace. They are written just after the response. */
  const recorded = async () => {
    await setImmediate();
    return db.select().from(traces).all();
  };
  const onlyTrace = async () => {
    const rows = await recorded();
    assert.equal(rows.length, 1);
    return rows[0];
  };
  return { db, app, send, recorded, onlyTrace };
}

async function assertOpenAiError(response: Response, status: number, code: string) {
  assert.equal(response.status, status);
  const { error } = await response.json();
  assert.deepEqual(Object.keys(error), ["message", "type", "param", "code"]);
  assert.equal(error.code, code);
  return error.message as string;
}

beforeEach(() => {
  // Never the developer's own settings.
  process.env.GEMINI_API_KEY = "env-gemini";
  process.env.GROQ_API_KEY = "env-groq";
  process.env.OPENAI_API_KEY = "env-openai";
  delete process.env.PEEK_PROXY_TARGET_URL;
  stubFetch(({ url }) => assert.fail(`Unexpected call to ${url}`));
});
afterEach(() => mock.restoreAll());

test("the model picks the provider and its key", async () => {
  const { send, recorded } = setup();
  const calls = stubFetch(() => chat());
  const custom = "https://openrouter.ai/api/v1/";
  const cases = [
    ["gemini-3.8-flash", "", GEMINI, "env-gemini", "google"],
    ["llama-x", "", GROQ, "env-groq", "groq"],
    ["mixtral-8x7b", "", GROQ, "env-groq", "groq"],
    ["openai/gpt-oss-120b", "", GROQ, "env-groq", "groq"],
    ["gpt-4o", "", OPENAI, "env-openai", "openai"],
    ["o3", "", OPENAI, "env-openai", "openai"],
    ["gpt-4o", "https://api.openai.com/v1/", OPENAI, "env-openai", "openai"],
    ["gemini-3.8-flash", custom, GEMINI, "env-gemini", "google"],
    ["qwen/qwen-9", custom, "https://openrouter.ai/api/v1/chat/completions", "env-openai", "openrouter.ai"],
    ["openai/gpt-oss-120b", custom, "https://openrouter.ai/api/v1/chat/completions", "env-openai", "openrouter.ai"],
  ];
  for (const [index, [model, target, url, key, provider]] of cases.entries()) {
    process.env.PEEK_PROXY_TARGET_URL = target;
    await (await send({ model })).text();
    assert.equal(calls[index].url, url, model);
    assert.equal(calls[index].headers.get("authorization"), `Bearer ${key}`);
    const trace = (await recorded()).at(-1)!;
    assert.deepEqual([trace.model, trace.provider], [model, provider]);
  }
});

test("a model without a known prefix goes to the provider that lists it, else to OpenAI", async () => {
  const { send, recorded } = setup();
  const calls = stubModelLists({}, () => chat());
  const cases = [
    ["gemma-9", GEMINI, "env-gemini", "google"],
    ["qwen/qwen-9", GROQ, "env-groq", "groq"],
    ["anything", OPENAI, "env-openai", "openai"],
  ];
  for (const [model, url, key, provider] of cases) {
    await (await send({ model })).text();
    const call = calls.at(-1)!;
    assert.deepEqual([call.url, call.headers.get("authorization")], [url, `Bearer ${key}`]);
    const trace = (await recorded()).at(-1)!;
    assert.deepEqual([trace.model, trace.provider, trace.costUsd], [model, provider, 0]);
  }
  // The three lists are loaded once.
  assert.equal(calls.length, 6);
});

test("the client's key wins, and only useful headers are forwarded", async () => {
  const { send } = setup();
  const calls = stubFetch(() => chat());
  await send({}, { authorization: "Bearer client-key", cookie: "a=b", "x-peek-project": "shop", accept: "text/x" });
  assert.deepEqual(Object.fromEntries(calls[0].headers), {
    accept: "text/x",
    authorization: "Bearer client-key",
    "content-type": "application/json",
  });
  await send({}, { authorization: "Bearer " });
  assert.equal(calls[1].headers.get("authorization"), "Bearer env-openai");
});

test("a missing key is a 401 that names the variable", async () => {
  const { send, recorded } = setup();
  process.env.GROQ_API_KEY = "";
  const message = await assertOpenAiError(await send({ model: "llama-x" }), 401, "MISSING_API_KEY");
  assert.match(message, /GROQ_API_KEY/);
  assert.deepEqual(await recorded(), []);
});

test("the body reaches the provider byte for byte", async () => {
  const { app } = setup();
  const calls = stubFetch(() => chat());
  const body = '{ "model":"gpt-4o",\n "unknown": 1.0, "messages" : [{"role":"user","content":"\\u00e9 é"}] }\n';
  await app.request("/v1/chat/completions", { ...jsonPost({}), body });
  assert.equal(calls[0].body, body);
});

test("a JSON answer is intact and recorded", async () => {
  const { db, send, onlyTrace } = setup();
  const body = '{"choices": [ {"message":{"content":"Hi"}} ],\n"usage":{"prompt_tokens":100,"completion_tokens":20}}';
  stubFetch(
    () =>
      new Response(body, {
        headers: {
          "content-type": "application/json",
          "content-encoding": "gzip",
          "content-length": "3",
          "set-cookie": "a=b",
          "access-control-allow-origin": "*",
          "x-request-id": "req_1",
          "x-ratelimit-remaining-tokens": "9",
        },
      }),
  );
  const response = await send({}, { origin: "http://localhost:3000", "x-peek-project": "shop" });
  assert.equal(await response.text(), body);
  const { headers } = response;
  for (const name of ["content-encoding", "content-length", "set-cookie"]) assert.equal(headers.get(name), null);
  assert.equal(headers.get("access-control-allow-origin"), "http://localhost:3000");
  assert.equal(headers.get("x-request-id"), "req_1");
  assert.equal(headers.get("x-ratelimit-remaining-tokens"), "9");

  const { id, startedAt, latencyMs, ...trace } = await onlyTrace();
  assert.ok(latencyMs > 0 && startedAt <= new Date().toISOString());
  assert.deepEqual(trace, {
    projectId: "shop",
    status: "success",
    model: "gpt-4o-mini",
    provider: "openai",
    promptTokens: 100,
    completionTokens: 20,
    costUsd: calculateCost("gpt-4o-mini", 100, 20),
    systemPrompt: "Be brief.",
    userPrompt: "Hello",
    response: "Hi",
    error: null,
    metadata: { source: "proxy", stream: false, httpStatus: 200 },
  });
  assert.deepEqual(db.select().from(projects).all().map(({ id }) => id), ["shop"]);
});

test("the default project is proxy-default, and images become placeholders", async () => {
  const { send, onlyTrace } = setup();
  stubFetch(() => chat());
  const content = [{ type: "text", text: "Look" }, { type: "image_url", image_url: { url: "data:..." } }];
  await (await send({ messages: [{ role: "developer", content: "Rules" }, { role: "user", content }] })).text();
  const trace = await onlyTrace();
  assert.equal(trace.projectId, "proxy-default");
  assert.equal(trace.systemPrompt, "Rules");
  assert.equal(trace.userPrompt, "Look\n[image_url]");
});

test("Gemini's thinking counts as output", async () => {
  const { send, onlyTrace } = setup();
  stubFetch(() => chat(undefined, { usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 40 } }));
  await (await send({ model: "gemini-3.8-flash" })).text();
  assert.equal((await onlyTrace()).completionTokens, 30);
});

test("a stream reaches the client as it comes, and is recorded at its end", async () => {
  const { send, recorded, onlyTrace } = setup();
  let upstream!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (controller) => void (upstream = controller) });
  stubFetch(() => new Response(body, { headers: { "content-type": "text/event-stream; charset=utf-8" } }));
  const response = await send({ stream: true });
  const reader = response.body!.getReader();

  const first = delta({ role: "assistant", content: "Hel" });
  upstream.enqueue(Buffer.from(first));
  assert.equal(Buffer.from((await reader.read()).value!).toString(), first);
  assert.deepEqual(await recorded(), []);

  upstream.enqueue(Buffer.from(delta({ content: "lo" }) + event({ choices: [], usage }) + "data: [DONE]\n\n"));
  upstream.close();
  while (!(await reader.read()).done);
  const trace = await onlyTrace();
  assert.equal(trace.response, "Hello");
  assert.deepEqual([trace.promptTokens, trace.completionTokens], [100, 20]);
  assert.deepEqual(trace.metadata, { source: "proxy", stream: true, httpStatus: 200 });
});

test("a stream cut anywhere, with CRLF and malformed lines, is intact and read in full", async () => {
  const { send, onlyTrace } = setup();
  const events = [
    ": ping\n\n",
    "data: {broken\n\n",
    delta({ content: "é" }),
    delta({ content: "🎉" }),
    event({ choices: [], x_groq: { usage } }),
    "data: [DONE]\n\n",
  ];
  const bytes = Buffer.from(events.join("").replaceAll("\n", "\r\n"));
  stubFetch(() => sse(...Array.from(bytes, (byte) => Uint8Array.of(byte))));
  const response = await send({ stream: true });
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
  const trace = await onlyTrace();
  assert.equal(trace.response, "é🎉");
  assert.equal(trace.completionTokens, 20);
});

test("tokens are estimated when the provider gives none", async () => {
  const { send, onlyTrace } = setup();
  stubFetch(() => sse(delta({ content: "12345678" }), "data: [DONE]\n\n"));
  await (await send({ stream: true })).text();
  const trace = await onlyTrace();
  // 9 + 14 + 12 + 5 characters of messages.
  assert.deepEqual([trace.promptTokens, trace.completionTokens], [10, 2]);
  assert.equal(trace.metadata.tokensEstimated, true);
});

test("tool calls are the answer when there is no text", async () => {
  const { send, recorded } = setup();
  const expected = JSON.stringify([{ name: "read", arguments: '{"a":1}' }, { name: "list", arguments: "{}" }]);

  stubFetch(() =>
    chat({
      content: null,
      tool_calls: [
        { id: "1", type: "function", function: { name: "read", arguments: '{"a":1}' } },
        { id: "2", type: "function", function: { name: "list", arguments: "{}" } },
      ],
    }),
  );
  await (await send()).text();

  const call = (index: number, id: string | undefined, fn: object) => delta({ tool_calls: [{ index, id, function: fn }] });
  stubFetch(() =>
    sse(
      call(0, "1", { name: "read", arguments: "" }),
      call(0, undefined, { arguments: '{"a"' }),
      call(0, undefined, { arguments: ":1}" }),
      // Same index with another id: still a second call.
      call(0, "2", { name: "list", arguments: "{}" }),
    ),
  );
  await (await send({ stream: true })).text();
  assert.deepEqual((await recorded()).map(({ response }) => response), [expected, expected]);
});

test("a provider's error is passed on, and recorded without its body", async () => {
  const { send, recorded } = setup();
  const body = '{"error":{"message":"Incorrect API key: client-key"}}';
  const headers = { "content-type": "application/json", "retry-after": "12" };
  for (const [status, code] of [[429, "rate_limited"], [401, "provider_error"], [500, "provider_error"]] as const) {
    stubFetch(() => new Response(body, { status, headers }));
    const response = await send({ stream: true }, { authorization: "Bearer client-key" });
    assert.equal(response.status, status);
    assert.equal(response.headers.get("retry-after"), "12");
    assert.equal(await response.text(), body);
    const trace = (await recorded()).at(-1)!;
    assert.equal(trace.error?.code, code);
    assert.equal(trace.response, null);
    assert.deepEqual([trace.promptTokens, trace.completionTokens, trace.costUsd], [0, 0, 0]);
    assert.deepEqual(trace.metadata, { source: "proxy", stream: true, httpStatus: status });
    assert.ok(!JSON.stringify(trace).includes("client-key"));
  }
});

test("an unreachable provider is a 502 that leaks nothing", async (t) => {
  const { send, recorded } = setup();
  const log = t.mock.method(console, "error", () => {});
  stubFetch(() => {
    throw new TypeError("Bearer client-key is not a legal HTTP header value");
  });
  const message = await assertOpenAiError(
    await send({}, { authorization: "Bearer client-key" }),
    502,
    "PROVIDER_UNREACHABLE",
  );
  stubFetch(() => {
    throw new TypeError("fetch failed", { cause: Object.assign(new Error(), { code: "UND_ERR_HEADERS_TIMEOUT" }) });
  });
  await assertOpenAiError(await send(), 504, "PROVIDER_TIMEOUT");
  const rows = await recorded();
  assert.deepEqual(rows.map(({ error }) => error?.code), ["provider_unreachable", "timeout"]);
  assert.ok(!(message + JSON.stringify(rows)).includes("client-key"));
  assert.equal(log.mock.callCount(), 0);
});

test("a stream that breaks or reports an error is recorded once, with its partial answer", async () => {
  const { send, recorded } = setup();
  stubFetch(() => sse(delta({ content: "Par" }), new Error("secret detail")));
  await assert.rejects((await send({ stream: true })).text(), (error: Error) => !error.message.includes("secret"));

  stubFetch(() => sse(delta({ content: "Par" }), event({ error: { message: "secret detail" } })));
  await (await send({ stream: true })).text();

  const rows = await recorded();
  assert.deepEqual(rows.map(({ error, response }) => [error?.code, response]), [
    ["provider_error", "Par"],
    ["provider_error", "Par"],
  ]);
  assert.ok(!JSON.stringify(rows).includes("secret"));
});

test("when the client leaves, the provider is stopped and the partial answer kept", async () => {
  const { send, recorded } = setup();
  for (const [last, code] of [["", "client_closed"], ["data: [DONE]\n\n", undefined]] as const) {
    let stopped = false;
    const body = new ReadableStream<Uint8Array>({
      start: (controller) => controller.enqueue(Buffer.from(delta({ content: "Par" }) + last)),
      cancel: () => void (stopped = true),
    });
    stubFetch(() => new Response(body, { headers: { "content-type": "text/event-stream" } }));
    const reader = (await send({ stream: true })).body!.getReader();
    await reader.read();
    await reader.cancel();
    assert.ok(stopped);
    const trace = (await recorded()).at(-1)!;
    assert.equal(trace.error?.code, code);
    assert.equal(trace.response, "Par");
  }

  // Before the provider has answered.
  const client = new AbortController();
  stubFetch(({ signal }) => {
    client.abort();
    signal.throwIfAborted();
    return assert.fail("The client's signal did not reach fetch.");
  });
  await send({}, {}, client.signal);
  const rows = await recorded();
  assert.equal(rows.length, 3);
  assert.equal(rows[2].error?.code, "client_closed");
});

test("a trace that cannot be recorded does not break the answer, nor log the prompt", async (t) => {
  const { db, send } = setup();
  const log = t.mock.method(console, "error", () => {});
  stubFetch(() => chat());
  db.$client.close();
  assert.match(await (await send()).text(), /Hi/);
  await setImmediate();
  assert.equal(log.mock.callCount(), 1);
  assert.ok(!String(log.mock.calls[0].arguments).includes("Hello"));
});

test("invalid requests are refused in OpenAI's format, without a trace", async () => {
  const { app, send, recorded } = setup();
  const post = (body: string, type = "application/json", host = "localhost") =>
    app.request(`http://${host}/v1/chat/completions`, { method: "POST", headers: { "content-type": type }, body });
  await assertOpenAiError(await post("{}", "text/plain"), 415, "UNSUPPORTED_MEDIA_TYPE");
  await assertOpenAiError(await post("{}", undefined, "evil.example"), 403, "FORBIDDEN");
  await assertOpenAiError(await post("{"), 400, "VALIDATION_ERROR");
  await assertOpenAiError(await send({ model: "" }), 400, "VALIDATION_ERROR");
  await assertOpenAiError(await send({ messages: "Hello" }), 400, "VALIDATION_ERROR");
  await assertOpenAiError(await app.request("/v1/responses", jsonPost({})), 404, "NOT_FOUND");
  process.env.PEEK_PROXY_TARGET_URL = "localhost:11434/v1";
  assert.match(await assertOpenAiError(await send(), 500, "INVALID_CONFIGURATION"), /PEEK_PROXY_TARGET_URL/);
  assert.deepEqual(await recorded(), []);

  const evil = await app.request("/v1/models", { headers: { origin: "https://evil.example" } });
  assert.equal(evil.headers.get("access-control-allow-origin"), null);
});

test("lists the models of the providers in OpenAI's format", async () => {
  stubModelLists();
  const { data } = await (await setup().app.request("/v1/models")).json();
  assert.deepEqual(data, [
    { id: "gemma-9", object: "model", created: 0, owned_by: "google" },
    { id: "qwen/qwen-9", object: "model", created: 0, owned_by: "groq" },
    { id: "gpt-99", object: "model", created: 0, owned_by: "openai" },
  ]);
});

test("without a key, lists the priced models", async () => {
  const { app } = setup();
  for (const key of ["GEMINI_API_KEY", "GROQ_API_KEY", "OPENAI_API_KEY"]) delete process.env[key];
  const { object, data } = await (await app.request("/v1/models")).json();
  assert.equal(object, "list");
  assert.deepEqual(
    data.map(({ id }: { id: string }) => id),
    Object.keys(MODEL_PRICING),
  );
  const find = (id: string) => data.find((model: { id: string }) => model.id === id);
  assert.deepEqual(find("gemini-3.8-flash"), { id: "gemini-3.8-flash", object: "model", created: 0, owned_by: "google" });
  assert.equal(find("openai/gpt-oss-120b").owned_by, "groq");
});
