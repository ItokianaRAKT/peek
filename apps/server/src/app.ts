import type { ApiError, Health } from "@peek/shared";
import { Hono, type Context, type MiddlewareHandler } from "hono";
import { cors } from "hono/cors";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { Db } from "./db/client.ts";
import { ApiHttpError } from "./errors.ts";
import { createModelRegistry } from "./model-registry.ts";
import { arenaRoutes } from "./routes/arena.ts";
import { modelRoutes } from "./routes/models.ts";
import { projectRoutes } from "./routes/projects.ts";
import { proxyRoutes } from "./routes/proxy.ts";
import { statsRoutes } from "./routes/stats.ts";
import { traceRoutes } from "./routes/traces.ts";

/** `/v1` errors have OpenAI's shape, the one its clients read. The others are an `ApiError`. */
function errorResponse(c: Context, status: ContentfulStatusCode, code: string, message: string) {
  if (!c.req.path.startsWith("/v1/")) return c.json<ApiError>({ code, message }, status);
  const type = status < 500 ? "invalid_request_error" : "server_error";
  return c.json({ error: { message, type, param: null, code } }, status);
}

export function createApp(db: Db) {
  const app = new Hono();
  const registry = createModelRegistry();

  // Stops DNS rebinding: a website whose domain resolves to 127.0.0.1 still sends its own Host.
  app.use(async (c, next) => {
    if (!["localhost", "127.0.0.1"].includes(new URL(c.req.url).hostname)) {
      throw new ApiHttpError(403, "FORBIDDEN", "This server only answers requests sent to localhost.");
    }
    await next();
  });

  app.use(cors({ origin: "http://localhost:3000" }));

  // JSON bodies force a CORS preflight. Without this, any website could post text/plain here.
  const requireJson: MiddlewareHandler = async (c, next) => {
    const contentType = c.req.header("content-type")?.split(";")[0].trim().toLowerCase();
    if (!["GET", "HEAD"].includes(c.req.method) && contentType !== "application/json") {
      throw new ApiHttpError(415, "UNSUPPORTED_MEDIA_TYPE", "Send the request with Content-Type: application/json.");
    }
    await next();
  };
  app.use("/api/*", requireJson);
  // Also keeps other websites from spending the provider keys.
  app.use("/v1/*", requireJson);

  app.get("/api/health", (c) => c.json<Health>({ status: "ok" }));
  app.route("/api", projectRoutes(db));
  app.route("/api", traceRoutes(db));
  app.route("/api", modelRoutes(registry));
  app.route("/api", arenaRoutes(db, registry));
  app.route("/api", statsRoutes(db));
  app.route("/v1", proxyRoutes(db, registry));

  app.notFound((c) => errorResponse(c, 404, "NOT_FOUND", "This route does not exist."));

  app.onError((error, c) => {
    if (error instanceof ApiHttpError) return errorResponse(c, error.status, error.code, error.message);
    console.error(error);
    return errorResponse(c, 500, "INTERNAL_ERROR", "Something went wrong on the server.");
  });

  return app;
}
