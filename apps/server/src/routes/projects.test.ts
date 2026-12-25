import assert from "node:assert/strict";
import { test } from "node:test";
import { projectSchema } from "@peek/shared";
import { createApp } from "../app.ts";
import { createDb } from "../db/client.ts";
import { projects, traces } from "../db/schema.ts";
import { seed } from "../db/seed.ts";
import { assertError, jsonPost } from "../test-utils.ts";

test("lists projects with the sorted distinct models of their own traces", async () => {
  const db = createDb(":memory:");
  const app = createApp(db);
  assert.deepEqual(await (await app.request("/api/projects")).json(), []);

  seed(db);
  db.insert(projects).values({ id: "empty", name: "Empty", createdAt: "2000-01-01T00:00:00.000Z" }).run();
  const response = await app.request("/api/projects");
  assert.equal(response.status, 200);
  const [empty, seeded] = projectSchema.array().parse(await response.json());
  assert.deepEqual(empty, { id: "empty", name: "Empty", models: [] });
  assert.equal(seeded.id, "my-ai-app");
  assert.deepEqual(seeded.models, [...new Set(db.select().from(traces).all().map(({ model }) => model))].sort());
});

test("creates a project with the given id, a slug of its name, or a uuid", async () => {
  const app = createApp(createDb(":memory:"));
  const create = async (body: object) => {
    const response = await app.request("/api/projects", jsonPost(body));
    assert.equal(response.status, 201);
    return projectSchema.parse(await response.json());
  };
  assert.deepEqual(await create({ name: "Shop", id: "shop-2" }), { id: "shop-2", name: "Shop", models: [] });
  assert.deepEqual(await create({ name: " Été à Paris ! " }), { id: "ete-a-paris", name: "Été à Paris !", models: [] });
  assert.match((await create({ name: "日本" })).id, /^[0-9a-f-]{36}$/);
});

test("rejects a taken id and an invalid body", async () => {
  const db = createDb(":memory:");
  const app = createApp(db);
  const create = (body: object) => app.request("/api/projects", jsonPost(body));
  await create({ name: "Shop" });
  await assertError(await create({ name: "Other", id: "shop" }), 409, "CONFLICT");
  await assertError(await create({ name: "shop!" }), 409, "CONFLICT");
  const { message } = await assertError(await create({ name: " ", id: "Not A Slug" }), 400, "VALIDATION_ERROR");
  assert.match(message, /name: .*id: /);
  assert.deepEqual(db.select().from(projects).all().map(({ name }) => name), ["Shop"]);
});
