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
