import { randomUUID } from "node:crypto";
import { calculateCost, type ingestTracePayloadSchema } from "@peek/shared";
import type { z } from "zod";
import type { Db } from "./client.ts";
import { projects, traces } from "./schema.ts";

/** Stores a validated trace, fills in its computed fields and creates its project when it is unknown. */
export function insertTrace(db: Db, payload: z.output<typeof ingestTracePayloadSchema>) {
  const { projectId, model, promptTokens, completionTokens, error } = payload;
  return db.transaction((tx) => {
    tx.insert(projects).values({ id: projectId, name: projectId }).onConflictDoNothing().run();
    return tx
      .insert(traces)
      .values({
        ...payload,
        id: `tr_${randomUUID()}`,
        status: error ? "error" : "success",
        startedAt: payload.startedAt ?? new Date().toISOString(),
        costUsd: payload.costUsd ?? calculateCost(model, promptTokens, completionTokens),
      })
      .returning()
      .get();
  });
}
