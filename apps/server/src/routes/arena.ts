import { randomUUID } from "node:crypto";
import {
  arenaRunRequestSchema,
  arenaVoteSchema,
  calculateCost,
  type ArenaComparisonResult,
  type ArenaModelResult,
  type ArenaRunRequest,
  type ArenaVote,
} from "@peek/shared";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import type { Db } from "../db/client.ts";
import { arenaRuns, arenaVotes, projects } from "../db/schema.ts";
import { ApiHttpError } from "../errors.ts";
import type { ModelRegistry } from "../model-registry.ts";
import { askModel, findProvider, ProviderError } from "../providers.ts";
import { parseBody } from "../validation.ts";

function isJson(text: string) {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

async function runModel(
  modelId: string,
  { systemPrompt, prompt }: ArenaRunRequest,
  registry: ModelRegistry,
): Promise<ArenaModelResult> {
  // Before the clock starts: loading the list of models is not the model's latency.
  const provider = await findProvider(modelId, registry);
  const start = performance.now();
  const latencyMs = () => Math.round(performance.now() - start);
  try {
    const { text, promptTokens, completionTokens } = await askModel({ model: modelId, systemPrompt, prompt }, provider);
    return {
      modelId,
      response: text,
      error: null,
      latencyMs: latencyMs(),
      costUsd: calculateCost(modelId, promptTokens, completionTokens),
      promptTokens,
      completionTokens,
      validJson: isJson(text),
    };
  } catch (error) {
    if (!(error instanceof ProviderError)) throw error;
    return {
      modelId,
      response: null,
      error: error.message,
      latencyMs: latencyMs(),
      costUsd: 0,
      promptTokens: 0,
      completionTokens: 0,
      validJson: false,
    };
  }
}

export function arenaRoutes(db: Db, registry: ModelRegistry) {
  const routes = new Hono();

  routes.post("/arena/compare", async (c) => {
    const request = await parseBody(c, arenaRunRequestSchema);
    const { projectId, systemPrompt, prompt, models } = request;
    const results = await Promise.all([
      runModel(models[0], request, registry),
      runModel(models[1], request, registry),
    ]);
    const runId = `run_${randomUUID()}`;
    db.transaction((tx) => {
      tx.insert(projects).values({ id: projectId, name: projectId }).onConflictDoNothing().run();
      tx.insert(arenaRuns).values({ id: runId, projectId, systemPrompt, prompt, results }).run();
    });
    return c.json<ArenaComparisonResult>({ runId, results });
  });

  routes.post("/arena/vote", async (c) => {
    const { runId, modelId } = await parseBody(c, arenaVoteSchema);
    const run = db.select().from(arenaRuns).where(eq(arenaRuns.id, runId)).get();
    if (!run) throw new ApiHttpError(404, "NOT_FOUND", "This arena run does not exist.");
    if (!run.results.some((result) => result.modelId === modelId)) {
      throw new ApiHttpError(400, "VALIDATION_ERROR", "modelId: This model was not part of the run.");
    }
    db.insert(arenaVotes)
      .values({ runId, modelId })
      .onConflictDoUpdate({ target: arenaVotes.runId, set: { modelId } })
      .run();
    return c.json<ArenaVote>({ runId, modelId });
  });

  return routes;
}
