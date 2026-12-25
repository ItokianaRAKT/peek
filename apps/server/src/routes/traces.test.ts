import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateCost, traceSchema, type IngestTracePayload } from "@peek/shared";
import { createApp } from "../app.ts";
import { createDb } from "../db/client.ts";
import { projects, traces } from "../db/schema.ts";
import { assertError, jsonPost } from "../test-utils.ts";

const minimal: IngestTracePayload = {
  projectId: "shop",
  model: "gpt-4o-mini",
  provider: "openai",
  latencyMs: 120.5,
  userPrompt: "Hello",
};

function setup() {
  const db = createDb(":memory:");
  const app = createApp(db);
  const ingest = async (extra: Partial<IngestTracePayload> = {}) => {
    const response = await app.request("/api/ingest", jsonPost({ ...minimal, ...extra }));
    assert.equal(response.status, 201);
    return traceSchema.parse(await response.json());
  };
  return { db, app, ingest };
}

test("ingest fills in the computed fields and creates the project once", async () => {
  const { db, ingest } = setup();
  const before = new Date().toISOString();
  const trace = await ingest({ promptTokens: 1000, completionTokens: 500 });
  assert.match(trace.id, /^tr_[0-9a-f-]{36}$/);
  assert.equal(trace.status, "success");
  assert.ok(trace.startedAt >= before && trace.startedAt <= new Date().toISOString());
  assert.equal(trace.costUsd, calculateCost("gpt-4o-mini", 1000, 500));
  assert.ok(trace.costUsd > 0);

  await ingest();
  assert.deepEqual(db.select().from(projects).all().map(({ id, name }) => [id, name]), [["shop", "shop"]]);
});

test("ingest keeps given values and derives the error status", async () => {
  const { db, ingest } = setup();
  const given = {
    startedAt: "2026-01-01T10:00:00.000Z",
    costUsd: 0,
    promptTokens: 1000,
    systemPrompt: "Be brief.",
    error: { code: "timeout", message: "Too slow." },
    metadata: { env: "test", retries: 2, cached: false },
  };
  const trace = await ingest(given);
  assert.deepEqual(trace, {
    ...minimal,
    ...given,
    id: trace.id,
    status: "error",
    completionTokens: 0,
    response: null,
  });
  assert.deepEqual(db.select().from(traces).all(), [trace]);
});

test("a rejected ingest stores nothing", async () => {
  const { db, app } = setup();
  const send = (body: unknown) => app.request("/api/ingest", jsonPost(body));
  const { message } = await assertError(await send({ ...minimal, latencyMs: -1 }), 400, "VALIDATION_ERROR");
  assert.match(message, /^latencyMs: /);
  await assertError(await send({ ...minimal, status: "error" }), 400, "VALIDATION_ERROR");
  const malformed = await app.request("/api/ingest", { ...jsonPost(null), body: "{oops" });
  await assertError(malformed, 400, "VALIDATION_ERROR");
  assert.equal(db.select().from(projects).all().length, 0);
});

test("lists a project's traces newest first, with filters", async () => {
  const { app, ingest } = setup();
  const list = async (query: Record<string, string>) => {
    const response = await app.request(`/api/traces?${new URLSearchParams({ projectId: "shop", ...query })}`);
    assert.equal(response.status, 200);
    return traceSchema.array().parse(await response.json()).map(({ id }) => id);
  };
  const at = (day: number) => `2026-01-0${day}T00:00:00.000Z`;
  const { id: old } = await ingest({ startedAt: at(1), userPrompt: "ÉTÉ à 100%", model: "gpt-4o" });
  const { id: recent } = await ingest({ startedAt: at(3), response: "snake_case" });
  const { id: failed } = await ingest({ startedAt: at(2), error: { code: "timeout", message: "Unsearched" } });
  await ingest({ projectId: "other" });

  assert.deepEqual(await list({}), [recent, failed, old]);
  assert.deepEqual(await list({ search: "", status: "", model: "" }), [recent, failed, old]);
  assert.deepEqual(await list({ status: "error" }), [failed]);
  assert.deepEqual(await list({ model: "gpt-4o" }), [old]);
  assert.deepEqual(await list({ projectId: "unknown" }), []);

  for (const search of ["été", "0%", "GPT-4O"]) assert.ok((await list({ search })).includes(old), search);
  assert.deepEqual(await list({ search: "%" }), [old]);
  assert.deepEqual(await list({ search: "_CASE" }), [recent]);
  assert.deepEqual(await list({ search: failed.toUpperCase() }), [failed]);
  assert.deepEqual(await list({ search: "unsearched" }), []);
  assert.deepEqual(await list({ search: "été", status: "error" }), []);

  const { id: a } = await ingest({ startedAt: at(4) });
  const { id: b } = await ingest({ startedAt: at(4) });
  assert.deepEqual((await list({})).slice(0, 2), [a, b].sort().reverse());
});

test("listing needs a projectId and a known status", async () => {
  const { app } = setup();
  for (const [query, field] of [["", "projectId"], ["?projectId=", "projectId"], ["?projectId=shop&status=ok", "status"]]) {
    const { message } = await assertError(await app.request(`/api/traces${query}`), 400, "VALIDATION_ERROR");
    assert.ok(message.startsWith(`${field}: `), message);
  }
});

test("reads one trace, or answers 404", async () => {
  const { app, ingest } = setup();
  const trace = await ingest();
  assert.deepEqual(await (await app.request(`/api/traces/${trace.id}`)).json(), trace);
  await assertError(await app.request("/api/traces/tr_nope"), 404, "NOT_FOUND");
});
