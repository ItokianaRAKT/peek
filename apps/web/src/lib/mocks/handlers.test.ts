import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import { arenaComparisonResultSchema, projectSchema, statsSummarySchema, traceSchema } from "@peek/shared";
import { getProjects, getStats, getTraceById, getTraces, runArenaComparison } from "./handlers.ts";
import { SCENARIOS } from "./scenarios.ts";

const projectId = "support-copilot";

test("mocks respect the API contracts", async () => {
  z.array(projectSchema).parse(await getProjects());
  const traces = z.array(traceSchema).parse(await getTraces(projectId, {}));
  assert.ok(traces.length > 0);
  assert.deepEqual(await getTraceById(traces[0].id), traces[0]);
  await assert.rejects(getTraceById("missing"), { code: "not_found" });
});

test("filters combine", async () => {
  const traces = await getTraces(projectId, { status: "error", model: "gpt-4o-mini", search: "GPT" });
  assert.ok(traces.length > 0);
  assert.ok(traces.every((trace) => trace.status === "error" && trace.model === "gpt-4o-mini"));
  assert.deepEqual(await getTraces("sandbox", {}), []);
});

test("stats add up and stay valid for an empty project", async () => {
  const week = statsSummarySchema.parse(await getStats(projectId, "7d"));
  assert.equal(week.activity.reduce((total, day) => total + day.requests, 0), week.totalRequests);
  assert.equal(week.models.reduce((total, model) => total + model.requests, 0), week.totalRequests);
  assert.equal(week.activity.reduce((total, day) => total + day.errors, 0), week.failedRequests);
  assert.ok(week.p50LatencyMs <= week.p95LatencyMs);
  assert.ok(week.previous);
  const empty = statsSummarySchema.parse(await getStats("sandbox", "30d"));
  assert.equal(empty.totalRequests, 0);
  assert.equal(empty.previous, null);
});

test("arena replays a known prompt and checks JSON for real", async () => {
  const invoice = SCENARIOS.find(({ feature }) => feature === "invoice-extraction")!;
  const { results } = arenaComparisonResultSchema.parse(
    await runArenaComparison({
      projectId,
      systemPrompt: invoice.system,
      prompt: invoice.user,
      models: ["gemini-3.8-flash", "openai/gpt-oss-120b"],
    }),
  );
  assert.deepEqual(results.map((result) => result.validJson), [true, false]);
});

test("the mock arena knows every model the page offers", async () => {
  const { results } = await runArenaComparison({
    projectId,
    systemPrompt: null,
    prompt: "Hello",
    models: ["gemini-3.5-flash-lite", "gemini-4-hydrogen"],
  });
  assert.ok(results.every(({ costUsd, error }) => costUsd > 0 && error === null));
});
