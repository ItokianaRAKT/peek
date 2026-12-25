import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { statsSummarySchema, type IngestTracePayload } from "@peek/shared";
import { createApp } from "../app.ts";
import { createDb } from "../db/client.ts";
import { assertError, jsonPost } from "../test-utils.ts";

/** The clock is frozen, so the UTC day cannot change during a test. */
function setup(t: TestContext, now = "2026-03-10T12:00:00.000Z") {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(now) });
  const app = createApp(createDb(":memory:"));
  const ingest = async (startedAt: string, extra: Partial<IngestTracePayload> = {}) => {
    const trace = { projectId: "shop", model: "m", provider: "p", latencyMs: 100, costUsd: 1, userPrompt: "Hi", startedAt };
    const response = await app.request("/api/ingest", jsonPost({ ...trace, ...extra }));
    assert.equal(response.status, 201);
    return (await response.json()).id as string;
  };
  const stats = async (range = "7d", projectId = "shop") => {
    const response = await app.request(`/api/stats?${new URLSearchParams({ projectId, range })}`);
    assert.equal(response.status, 200);
    return statsSummarySchema.parse(await response.json());
  };
  return { app, ingest, stats };
}

const error = { code: "timeout", message: "Too slow." };

// Just after and just before midnight: only the UTC day counts, not the last 24 hours.
for (const now of ["2026-03-10T00:00:00.000Z", "2026-03-10T23:59:59.999Z"]) {
  test(`periods are whole UTC days, at ${now}`, async (t) => {
    const { ingest, stats } = setup(t, now);
    await ingest("2026-03-11T00:00:00.000Z", { error }); // tomorrow
    await ingest("2026-03-10T23:59:59.999Z");
    await ingest("2026-03-04T00:00:00.000Z", { costUsd: 2 }); // first day of 7d
    await ingest("2026-03-03T23:59:59.999Z", { costUsd: 4, latencyMs: 300 }); // last day before 7d
    await ingest("2026-02-25T00:00:00.000Z", { costUsd: 8 }); // first day of the previous 7d
    await ingest("2026-02-24T23:59:59.999Z", { costUsd: 16 });
    await ingest("2026-02-09T00:00:00.000Z", { costUsd: 32 }); // first day of 30d
    await ingest("2026-02-08T23:59:59.999Z", { costUsd: 64 }); // last day before 30d
    await ingest("2026-01-10T00:00:00.000Z", { costUsd: 128 }); // first day of the previous 30d
    await ingest("2026-01-09T23:59:59.999Z", { costUsd: 256 });
    await ingest(now, { projectId: "other" });

    const week = await stats("7d");
    assert.equal(week.totalCostUsd, 1 + 2);
    assert.deepEqual(week.previous, { totalRequests: 2, totalCostUsd: 4 + 8, avgLatencyMs: 200 });
    assert.equal(week.failedRequests, 0);

    const month = await stats("30d");
    assert.equal(month.totalCostUsd, 1 + 2 + 4 + 8 + 16 + 32);
    assert.equal(month.previous?.totalCostUsd, 64 + 128);
  });
}

test("sums tokens, ranks latencies and groups by model", async (t) => {
  const { ingest, stats } = setup(t);
  // 20 traces with latencies 20, 40 ... 400, inserted out of order.
  for (let i = 20; i >= 1; i--) {
    const model = i <= 10 ? "top" : i <= 15 ? "b" : "a";
    await ingest("2026-03-10T08:00:00.000Z", { model, latencyMs: i * 20, promptTokens: 2, completionTokens: 1 });
  }
  const summary = await stats();
  assert.equal(summary.totalRequests, 20);
  assert.equal(summary.totalTokens, 60);
  assert.equal(summary.avgLatencyMs, 210);
  assert.equal(summary.p50LatencyMs, 200);
  assert.equal(summary.p95LatencyMs, 380);
  assert.equal(summary.previous, null);
  assert.deepEqual(summary.models, [
    { model: "top", requests: 10, avgLatencyMs: 110, costUsd: 10 },
    { model: "a", requests: 5, avgLatencyMs: 360, costUsd: 5 },
    { model: "b", requests: 5, avgLatencyMs: 260, costUsd: 5 },
  ]);
});

test("activity covers the last 7 days for both ranges, errors are the 5 newest", async (t) => {
  const { ingest, stats } = setup(t);
  const ids: string[] = [];
  for (const day of ["01", "04", "05", "08", "09", "10"]) {
    ids.unshift(await ingest(`2026-03-${day}T06:00:00.000Z`, { error }));
  }
  await ingest("2026-03-10T07:00:00.000Z");

  for (const range of ["7d", "30d"]) {
    const { activity, recentErrors } = await stats(range);
    assert.deepEqual(
      activity.map(({ date, requests, errors }) => [date, requests, errors]),
      [
        ["2026-03-04", 1, 1],
        ["2026-03-05", 1, 1],
        ["2026-03-06", 0, 0],
        ["2026-03-07", 0, 0],
        ["2026-03-08", 1, 1],
        ["2026-03-09", 1, 1],
        ["2026-03-10", 2, 1],
      ],
    );
    assert.deepEqual(recentErrors.map(({ traceId }) => traceId), ids.slice(0, 5));
    assert.deepEqual(recentErrors[0], { traceId: ids[0], model: "m", error, occurredAt: "2026-03-10T06:00:00.000Z" });
  }
  assert.equal((await stats("30d")).failedRequests, 6);
});

test("an unknown project has a zero summary", async (t) => {
  const { stats } = setup(t);
  const { activity, ...rest } = await stats("30d", "unknown");
  assert.deepEqual(rest, {
    totalRequests: 0,
    failedRequests: 0,
    totalTokens: 0,
    totalCostUsd: 0,
    avgLatencyMs: 0,
    p50LatencyMs: 0,
    p95LatencyMs: 0,
    previous: null,
    models: [],
    recentErrors: [],
  });
  assert.deepEqual(activity.map(({ requests }) => requests), Array(7).fill(0));
});

test("stats need a projectId and a known range", async (t) => {
  const { app } = setup(t);
  for (const [query, field] of [["range=7d", "projectId"], ["projectId=shop", "range"], ["projectId=shop&range=1d", "range"]]) {
    const { message } = await assertError(await app.request(`/api/stats?${query}`), 400, "VALIDATION_ERROR");
    assert.ok(message.startsWith(`${field}: `), message);
  }
});
