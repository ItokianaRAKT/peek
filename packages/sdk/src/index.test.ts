import assert from "node:assert/strict";
import { test } from "node:test";
import { ingestTracePayloadSchema } from "@peek/shared";
import { createPeekClient } from "./index.ts";

const meta = { model: "gpt-4o-mini", provider: "openai", userPrompt: "Hello" };

test("withPeek records a success and an error without changing them", async (t) => {
  const bodies: string[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    bodies.push(String(init.body));
    return new Response("{}", { status: 201 });
  });
  const { withPeek } = createPeekClient({ project: "my-ai-app" });

  const result = { text: "Hi", inputTokens: 3, outputTokens: 1 };
  assert.equal(await withPeek(meta, async () => result), result);

  const failure = Object.assign(new Error("Slow down."), { status: 429 });
  await assert.rejects(
    withPeek(meta, () => Promise.reject(failure)),
    (error) => error === failure,
  );

  await new Promise(setImmediate);
  const [success, error] = bodies.map((body) => ingestTracePayloadSchema.parse(JSON.parse(body)));
  assert.equal(success.projectId, "my-ai-app");
  assert.equal(success.response, "Hi");
  assert.deepEqual([success.promptTokens, success.completionTokens], [3, 1]);
  assert.ok(success.startedAt);
  assert.equal(success.error, null);
  assert.deepEqual(error.error, { code: "rate_limited", message: "Slow down." });
});
