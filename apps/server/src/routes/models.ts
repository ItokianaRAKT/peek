import type { ModelInfo } from "@peek/shared";
import { Hono } from "hono";
import type { ModelRegistry } from "../model-registry.ts";

export function modelRoutes(registry: ModelRegistry) {
  const routes = new Hono();
  routes.get("/models", async (c) => c.json<ModelInfo[]>(await registry.list()));
  routes.post("/models/refresh", async (c) => c.json<ModelInfo[]>(await registry.refresh()));
  return routes;
}
