import type { ApiError, Health } from "@peek/shared";
import { Hono } from "hono";
import { cors } from "hono/cors";
import type { Db } from "./db/client.ts";
import { ApiHttpError } from "./errors.ts";
import { arenaRoutes } from "./routes/arena.ts";
import { projectRoutes } from "./routes/projects.ts";
import { statsRoutes } from "./routes/stats.ts";
import { traceRoutes } from "./routes/traces.ts";

export function createApp(db: Db) {
  const app = new Hono();

  // Stops DNS rebinding: a website whose domain resolves to 127.0.0.1 still sends its own Host.
  app.use(async (c, next) => {
    if (!["localhost", "127.0.0.1"].includes(new URL(c.req.url).hostname)) {
      throw new ApiHttpError(403, "FORBIDDEN", "This server only answers requests sent to localhost.");
    }
    await next();
  });

  app.use(cors({ origin: "http://localhost:3000" }));

  // JSON bodies force a CORS preflight. Without this, any website could post text/plain here.
  app.use("/api/*", async (c, next) => {
    const contentType = c.req.header("content-type")?.split(";")[0].trim().toLowerCase();
    if (!["GET", "HEAD"].includes(c.req.method) && contentType !== "application/json") {
      throw new ApiHttpError(415, "UNSUPPORTED_MEDIA_TYPE", "Send the request with Content-Type: application/json.");
    }
    await next();
  });

  app.get("/api/health", (c) => c.json<Health>({ status: "ok" }));
  app.route("/api", projectRoutes(db));
  app.route("/api", traceRoutes(db));
  app.route("/api", arenaRoutes(db));
  app.route("/api", statsRoutes(db));

  app.notFound((c) => c.json<ApiError>({ code: "NOT_FOUND", message: "This route does not exist." }, 404));

  app.onError((error, c) => {
    if (error instanceof ApiHttpError) {
      return c.json<ApiError>({ code: error.code, message: error.message }, error.status);
    }
    console.error(error);
    return c.json<ApiError>({ code: "INTERNAL_ERROR", message: "Something went wrong on the server." }, 500);
  });

  return app;
}
