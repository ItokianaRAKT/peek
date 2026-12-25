import type { ArenaComparisonResult, Trace } from "@peek/shared";
import { index, integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

const createdAt = () =>
  text("created_at")
    .notNull()
    .$defaultFn(() => new Date().toISOString());

export const projects = sqliteTable("projects", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  createdAt: createdAt(),
});

const projectId = () =>
  text("project_id")
    .notNull()
    .references(() => projects.id);

export const traces = sqliteTable(
  "traces",
  {
    id: text("id").primaryKey(),
    projectId: projectId(),
    status: text("status").$type<Trace["status"]>().notNull(),
    model: text("model").notNull(),
    provider: text("provider").notNull(),
    /** ISO 8601 UTC with milliseconds, so text order is time order. */
    startedAt: text("started_at").notNull(),
    latencyMs: real("latency_ms").notNull(),
    promptTokens: integer("prompt_tokens").notNull(),
    completionTokens: integer("completion_tokens").notNull(),
    costUsd: real("cost_usd").notNull(),
    systemPrompt: text("system_prompt"),
    userPrompt: text("user_prompt").notNull(),
    response: text("response"),
    error: text("error", { mode: "json" }).$type<Trace["error"]>(),
    metadata: text("metadata", { mode: "json" }).$type<Trace["metadata"]>().notNull(),
  },
  (table) => [index("traces_project_started_at_idx").on(table.projectId, table.startedAt)],
);

export const arenaRuns = sqliteTable("arena_runs", {
  id: text("id").primaryKey(),
  projectId: projectId(),
  systemPrompt: text("system_prompt"),
  prompt: text("prompt").notNull(),
  results: text("results", { mode: "json" }).$type<ArenaComparisonResult["results"]>().notNull(),
  createdAt: createdAt(),
});

/** The run id is the key: one vote per run. */
export const arenaVotes = sqliteTable("arena_votes", {
  runId: text("run_id")
    .primaryKey()
    .references(() => arenaRuns.id),
  modelId: text("model_id").notNull(),
  createdAt: createdAt(),
});
