import assert from "node:assert/strict";
import { test } from "node:test";
import { ingestTracePayloadSchema, traceSchema, type IngestTracePayload } from "./trace.ts";

const minimal: IngestTracePayload = {
  projectId: "my-ai-app",
  model: "gpt-4o-mini",
  provider: "openai",
  latencyMs: 120,
  userPrompt: "Hello",
};
const error = { code: "timeout", message: "Too slow." };

const accepts = (extra: object) => ingestTracePayloadSchema.safeParse({ ...minimal, ...extra }).success;

test("fills defaults and leaves server-computed fields absent", () => {
  assert.deepEqual(ingestTracePayloadSchema.parse(minimal), {
    ...minimal,
    promptTokens: 0,
    completionTokens: 0,
    systemPrompt: null,
    response: null,
    error: null,
    metadata: {},
  });
});

test("converts startedAt to the UTC format of stored traces", () => {
  const { startedAt } = ingestTracePayloadSchema.parse({ ...minimal, startedAt: "2026-01-01T01:30:00+02:00" });
  assert.equal(startedAt, "2025-12-31T23:30:00.000Z");
  assert.ok(traceSchema.shape.startedAt.safeParse(startedAt).success);
  assert.ok(!accepts({ startedAt: "yesterday" }));
});

test("rejects empty identifiers and a missing prompt", () => {
  for (const extra of [{ projectId: "" }, { model: "" }, { provider: "" }, { userPrompt: undefined }]) {
    assert.ok(!accepts(extra), JSON.stringify(extra));
  }
});

test("status must agree with error when given", () => {
  assert.ok(accepts({ error }));
  assert.ok(accepts({ status: "error", error }));
  assert.ok(accepts({ status: "success", error: null }));
  assert.ok(!accepts({ status: "error" }));
  assert.ok(!accepts({ status: "success", error }));
});
