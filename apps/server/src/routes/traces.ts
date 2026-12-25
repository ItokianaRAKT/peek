import { randomUUID } from "node:crypto";
import {
  calculateCost,
  ingestTracePayloadSchema,
  traceFiltersSchema,
  traceSchema,
  type Trace,
} from "@peek/shared";
import { and, desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import type { Db } from "../db/client.ts";
import { projects, traces } from "../db/schema.ts";
import { ApiHttpError } from "../errors.ts";
import { parseBody, parseQuery } from "../validation.ts";

const listQuerySchema = traceFiltersSchema.extend({ projectId: traceSchema.shape.projectId });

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

  // shortcut: returns every match, add pagination to the contract when projects outgrow one response.
  routes.get("/traces", (c) => {
    const { projectId, search, status, model } = parseQuery(c, listQuerySchema);
    const rows = db
      .select()
      .from(traces)
      .where(
        and(
          eq(traces.projectId, projectId),
          status ? eq(traces.status, status) : undefined,
          model ? eq(traces.model, model) : undefined,
        ),
      )
      .orderBy(desc(traces.startedAt), desc(traces.id))
      .all();
    // Not in SQL: SQLite only folds the case of ASCII letters, and LIKE has wildcards.
    const needle = search?.toLowerCase();
    const matches = needle
      ? rows.filter(({ id, model, userPrompt, response }) =>
          [id, model, userPrompt, response ?? ""].some((text) => text.toLowerCase().includes(needle)),
        )
      : rows;
    return c.json<Trace[]>(matches);
  });

  routes.get("/traces/:id", (c) => {
    const trace = db.select().from(traces).where(eq(traces.id, c.req.param("id"))).get();
    if (!trace) throw new ApiHttpError(404, "NOT_FOUND", "This trace does not exist.");
    return c.json<Trace>(trace);
  });

  return routes;
}
