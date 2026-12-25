import { randomUUID } from "node:crypto";
import { calculateCost, ingestTracePayloadSchema, type Trace } from "@peek/shared";
import { Hono } from "hono";
import type { Db } from "../db/client.ts";
import { projects, traces } from "../db/schema.ts";
import { parseBody } from "../validation.ts";

export function traceRoutes(db: Db) {
  const routes = new Hono();

  routes.post("/ingest", async (c) => {
    const payload = await parseBody(c, ingestTracePayloadSchema);
    const { projectId, model, promptTokens, completionTokens, error } = payload;
    const trace: Trace = {
      ...payload,
      id: `tr_${randomUUID()}`,
      status: error ? "error" : "success",
      startedAt: payload.startedAt ?? new Date().toISOString(),
      costUsd: payload.costUsd ?? calculateCost(model, promptTokens, completionTokens),
    };
    const stored = db.transaction((tx) => {
      tx.insert(projects).values({ id: projectId, name: projectId }).onConflictDoNothing().run();
      return tx.insert(traces).values(trace).returning().get();
    });
    return c.json<Trace>(stored, 201);
  });

  return routes;
}
