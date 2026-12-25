import assert from "node:assert/strict";
import { test } from "node:test";
import { traceSchema, type Trace } from "@peek/shared";
import { createDb } from "./client.ts";
import { projects, traces } from "./schema.ts";
import { seed } from "./seed.ts";

test("seeds an empty database once, with valid traces", () => {
  const db = createDb(":memory:");
  seed(db);
  const rows: Trace[] = db.select().from(traces).all();
  seed(db);
  assert.deepEqual(db.select().from(traces).all(), rows);
  assert.deepEqual(db.select().from(projects).all().map(({ id }) => id), ["my-ai-app"]);

  for (const row of rows) {
    assert.deepEqual(traceSchema.parse(row), row);
    assert.ok(row.costUsd > 0, `${row.model} has no price`);
  }
  const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
  assert.ok(rows.some(({ startedAt }) => startedAt < weekAgo));
  assert.ok(rows.some(({ startedAt }) => startedAt > weekAgo));
  assert.ok(rows.some(({ status }) => status === "error"));
});

test("leaves a database that already has a project alone", () => {
  const db = createDb(":memory:");
  db.insert(projects).values({ id: "mine", name: "Mine" }).run();
  seed(db);
  assert.deepEqual(db.select().from(projects).all().map(({ id }) => id), ["mine"]);
  assert.equal(db.select().from(traces).all().length, 0);
});

test("foreign keys are enforced", () => {
  const db = createDb(":memory:");
  seed(db);
  assert.throws(() => db.delete(projects).run(), /FOREIGN KEY/);
});
