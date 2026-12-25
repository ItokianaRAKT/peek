import { randomUUID } from "node:crypto";
import { createProjectSchema, type Project } from "@peek/shared";
import { asc } from "drizzle-orm";
import { Hono } from "hono";
import type { Db } from "../db/client.ts";
import { projects, traces } from "../db/schema.ts";
import { ApiHttpError } from "../errors.ts";
import { parseBody } from "../validation.ts";

const slugify = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export function projectRoutes(db: Db) {
  const routes = new Hono();

  routes.get("/projects", (c) => {
    const rows = db.select().from(projects).orderBy(asc(projects.createdAt), asc(projects.id)).all();
    const seen = db
      .selectDistinct({ projectId: traces.projectId, model: traces.model })
      .from(traces)
      .orderBy(asc(traces.model))
      .all();
    return c.json<Project[]>(
      rows.map(({ id, name }) => ({
        id,
        name,
        models: seen.filter(({ projectId }) => projectId === id).map(({ model }) => model),
      })),
    );
  });

  routes.post("/projects", async (c) => {
    const { name, id = slugify(name) || randomUUID() } = await parseBody(c, createProjectSchema);
    const { changes } = db.insert(projects).values({ id, name }).onConflictDoNothing().run();
    if (changes === 0) throw new ApiHttpError(409, "CONFLICT", `A project with the id "${id}" already exists.`);
    return c.json<Project>({ id, name, models: [] }, 201);
  });

  return routes;
}
