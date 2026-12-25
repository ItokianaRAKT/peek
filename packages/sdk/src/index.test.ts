import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test, type TestContext } from "node:test";
import { ingestTracePayloadSchema } from "@peek/shared";
import { createPeekClient, type CallMeta } from "./index.ts";

// An unhandled rejection fails the running test: node --test reports it on its own.

const PROMPT = "private prompt";
const ANSWER = "private answer";
const meta = { model: "gpt-4o-mini", provider: "openai", userPrompt: PROMPT };

/** Lets background work that does not wait for the network finish. */
const settle = () => new Promise(setImmediate);

/** Replaces the network. Every body must be a valid payload. */
function captureTraces(t: TestContext) {
  const urls: string[] = [];
  const traces: ReturnType<typeof ingestTracePayloadSchema.parse>[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    urls.push(url);
    traces.push(ingestTracePayloadSchema.parse(JSON.parse(String(init.body))));
    return new Response("{}", { status: 201 });
  });
  return { urls, traces };
}

function capturePrints(t: TestContext) {
  const lines: string[] = [];
  for (const method of ["log", "info", "warn", "error", "debug"] as const) {
    t.mock.method(console, method, (...args: unknown[]) => void lines.push(args.join(" ")));
  }
  return lines;
}

async function listen(t: TestContext, onRequest: () => void) {
  const server = createServer(onRequest).listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const close = () => {
    server.closeAllConnections();
    return new Promise((resolve) => server.close(resolve));
  };
  t.after(close);
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close };
}

test("withPeek returns the result unchanged and records it", async (t) => {
  const { traces } = captureTraces(t);
  const { withPeek } = createPeekClient({ project: "my-ai-app" });
  const result = { text: ANSWER, inputTokens: 3, outputTokens: 1 };
  const before = Date.now();
  assert.equal(
    await withPeek({ ...meta, systemPrompt: "Be brief.", metadata: { feature: "chat", retry: 1 } }, async () => result),
    result,
  );
  await settle();
  const [{ startedAt, latencyMs, ...trace }] = traces;
  assert.deepEqual(trace, {
    ...meta,
    projectId: "my-ai-app",
    systemPrompt: "Be brief.",
    metadata: { feature: "chat", retry: 1 },
    response: ANSWER,
    error: null,
    promptTokens: 3,
    completionTokens: 1,
  });
  const started = Date.parse(startedAt!);
  assert.ok(started >= before && started <= Date.now());
});

test("latency covers the call only", async (t) => {
  const { traces } = captureTraces(t);
  let clock = 1000;
  t.mock.method(performance, "now", () => clock);
  const { withPeek } = createPeekClient({ project: "p" });

  const extract = () => {
    clock += 5000;
    return {};
  };
  await withPeek({ ...meta, extract }, async () => {
    await settle();
    clock += 250.5;
  });
  await withPeek(meta, async () => {
    await settle();
    clock += 40;
    throw new Error("Oops.");
  }).catch(() => {});
  await settle();
  assert.deepEqual(traces.map(({ latencyMs }) => latencyMs), [250.5, 40]);
});

test("withPeek rethrows exactly what was thrown and records it", async (t) => {
  const { traces } = captureTraces(t);
  const { withPeek } = createPeekClient({ project: "p" });
  const failure = Object.assign(new Error("Slow down."), { status: 429 });
  const calls: [thrown: unknown, fn: () => Promise<never>][] = [
    [failure, () => Promise.reject(failure)],
    ["plain string", () => Promise.reject("plain string")],
    [
      failure,
      () => {
        throw failure;
      },
    ],
  ];
  for (const [expected, fn] of calls) {
    await assert.rejects(withPeek(meta, fn), (thrown) => thrown === expected);
  }
  await settle();
  const rateLimited = { code: "rate_limited", message: "Slow down." };
  assert.deepEqual(
    traces.map(({ error }) => error),
    [rateLimited, { code: "unknown_error", message: "plain string" }, rateLimited],
  );
  assert.ok(traces.every(({ response }) => response === null));
});

test("a trace that cannot be sent is silent, and debug gives the reason only", async (t) => {
  const stopped = await listen(t, () => {});
  await stopped.close();
  const hanging = await listen(t, () => {});
  const circular: Record<string, unknown> = {};
  circular.self = circular;
  const respond = (status: number, body: string) => async () => new Response(body, { status });

  const cases: { name: string; reason: RegExp; endpoint?: string; metadata?: unknown; fetch?: () => Promise<Response> }[] = [
    { name: "server down", endpoint: stopped.url, reason: /ECONNREFUSED/ },
    { name: "no answer", endpoint: hanging.url, reason: /timeout/ },
    { name: "invalid URL", endpoint: "not a url", reason: /URL/ },
    { name: "circular metadata", metadata: circular, reason: /circular/ },
    { name: "BigInt metadata", metadata: { id: 1n }, reason: /BigInt/ },
    {
      name: "refused",
      fetch: respond(400, '{"code":"VALIDATION_ERROR","message":"metadata: Invalid input"}'),
      reason: /HTTP 400 VALIDATION_ERROR: metadata: Invalid input$/,
    },
    { name: "other server failing", fetch: respond(502, `<p>${PROMPT}</p>`), reason: /HTTP 502$/ },
  ];

  for (const { name, reason, endpoint, metadata, fetch } of cases) {
    await t.test(name, async (t) => {
      if (fetch) t.mock.method(globalThis, "fetch", fetch);
      const lines = capturePrints(t);
      for (const debug of [false, true]) {
        const { withPeek, logTrace } = createPeekClient({ project: "p", endpoint, timeoutMs: 200, debug });
        const call = { ...meta, metadata } as CallMeta<string>;
        assert.equal(await withPeek(call, async () => ANSWER), ANSWER);
        // The host has its answer while Peek is still being waited for.
        if (endpoint === hanging.url) assert.equal(lines.length, 0);
        logTrace({ ...call, latencyMs: 1 });
        // With a real connection, longer than timeoutMs so that a late print is seen too.
        await new Promise((resolve) => setTimeout(resolve, endpoint?.startsWith("http") ? 400 : 20));
        assert.equal(lines.length, debug ? 2 : 0);
      }
      for (const line of lines) {
        assert.match(line, reason);
        assert.ok(!line.includes(PROMPT) && !line.includes(ANSWER));
      }
    });
  }
});

test("enabled: false sends nothing", async (t) => {
  const { urls } = captureTraces(t);
  const { withPeek, logTrace } = createPeekClient({ project: "p", enabled: false });
  assert.equal(await withPeek(meta, async () => ANSWER), ANSWER);
  await assert.rejects(withPeek(meta, () => Promise.reject(new Error("Oops."))), /Oops/);
  logTrace({ ...meta, latencyMs: 1 });
  await settle();
  assert.deepEqual(urls, []);
});

test("the endpoint option wins over PEEK_API_URL, then the default", async (t) => {
  const { urls } = captureTraces(t);
  const saved = process.env.PEEK_API_URL;
  t.after(() => {
    if (saved === undefined) delete process.env.PEEK_API_URL;
    else process.env.PEEK_API_URL = saved;
  });
  const log = (endpoint?: string) => createPeekClient({ project: "p", endpoint }).logTrace({ ...meta, latencyMs: 1 });

  process.env.PEEK_API_URL = "http://env:1/";
  log("http://option:2//");
  log();
  process.env.PEEK_API_URL = "";
  log();
  await settle();
  assert.deepEqual(urls, [
    "http://option:2/api/ingest",
    "http://env:1/api/ingest",
    "http://localhost:4242/api/ingest",
  ]);
});

test("logTrace sends the given data and cleans the token counts", async (t) => {
  const { traces } = captureTraces(t);
  const { logTrace } = createPeekClient({ project: "my-ai-app" });
  const data = {
    ...meta,
    startedAt: "2026-01-02T03:04:05.000Z",
    latencyMs: 1200,
    error: { code: "timeout", message: "Too long." },
  };
  logTrace({ ...data, inputTokens: 12, outputTokens: 6 });
  for (const tokens of [1.6, -3, NaN, Infinity, "12", undefined]) logTrace({ ...data, inputTokens: tokens as number });
  await settle();
  assert.deepEqual(traces[0], {
    ...data,
    projectId: "my-ai-app",
    systemPrompt: null,
    response: null,
    metadata: {},
    promptTokens: 12,
    completionTokens: 6,
  });
  assert.deepEqual(traces.slice(1).map(({ promptTokens }) => promptTokens), [2, 0, 0, 0, 0, 0]);
});

test("a custom extract is used, and its failure only loses the answer and tokens", async (t) => {
  const { traces } = captureTraces(t);
  const lines = capturePrints(t);
  const { withPeek } = createPeekClient({ project: "p", debug: true });
  const result = { body: ANSWER, cost: { in: 3, out: 1 } };
  const extracts: CallMeta<typeof result>["extract"][] = [
    ({ body, cost }) => ({ response: body, inputTokens: cost.in, outputTokens: cost.out }),
    ({ body }) => JSON.parse(body),
    // What an untyped caller can pass.
    (async () => Promise.reject(new Error(ANSWER))) as any,
  ];
  for (const extract of extracts) assert.equal(await withPeek({ ...meta, extract }, async () => result), result);
  await settle();
  assert.deepEqual(
    traces.map(({ response, promptTokens, completionTokens }) => [response, promptTokens, completionTokens]),
    [[ANSWER, 3, 1], [null, 0, 0], [null, 0, 0]],
  );
  assert.equal(lines.length, 2);
  assert.ok(lines.every((line) => !line.includes(ANSWER) && !line.includes("JSON")));
});
