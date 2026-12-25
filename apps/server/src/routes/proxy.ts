import { setImmediate } from "node:timers";
import { ingestTracePayloadSchema, MODEL_PRICING, type ApiError } from "@peek/shared";
import { Hono } from "hono";
import { z } from "zod";
import { readCompletion, readMessages } from "../chat-completions.ts";
import type { Db } from "../db/client.ts";
import { insertTrace } from "../db/traces.ts";
import { ApiHttpError } from "../errors.ts";
import { countTokens, findProxyTarget, httpError, PROVIDER_MODEL_IDS } from "../providers.ts";
import { parseBody } from "../validation.ts";

/** Only what Peek needs: the provider checks the rest. */
const requestSchema = z.object({ model: z.string().min(1), messages: z.array(z.any()), stream: z.unknown().optional() });

// fetch has already decompressed the body, and the other headers belong to the provider's own connection or site.
const DROPPED_HEADERS =
  /^(connection|keep-alive|proxy-.*|te|trailer|transfer-encoding|upgrade|content-encoding|content-length|set-cookie|access-control-.*|alt-svc|strict-transport-security)$/;

const CLIENT_CLOSED: ApiError = {
  code: "client_closed",
  message: "The client closed the connection before the end of the answer.",
};

export function proxyRoutes(db: Db) {
  const routes = new Hono();

  // The aliases that only the arena translates are left out: here the provider gets the id as it is.
  routes.get("/models", (c) =>
    c.json({
      object: "list",
      data: Object.keys(MODEL_PRICING)
        .filter((id) => !PROVIDER_MODEL_IDS.has(id))
        // `created` is required by the format, and Peek does not know it.
        .map((id) => ({ id, object: "model", created: 0, owned_by: findProxyTarget(id).name.toLowerCase() })),
    }),
  );

  routes.post("/chat/completions", async (c) => {
    // First, so the provider gets the exact bytes: parseBody then reads this copy.
    const requestBody = await c.req.arrayBuffer();
    const { model, messages, stream } = await parseBody(c, requestSchema);
    const target = findProxyTarget(model);
    const clientKey = c.req.header("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
    const key = clientKey ?? process.env[target.envKey];
    if (!key) {
      throw new ApiHttpError(
        401,
        "MISSING_API_KEY",
        `No API key for ${target.name}. Send it as "Authorization: Bearer <key>", or set ${target.envKey} in apps/server/.env and restart the server.`,
      );
    }

    const projectId = c.req.header("x-peek-project")?.trim() || "proxy-default";
    const startedAt = new Date().toISOString();
    const start = performance.now();
    const { signal } = c.req.raw;
    let recorded = false;

    /** Records the call once. `upstream` is absent when the provider sent no answer. */
    function record(error: ApiError | null, httpStatus?: number, upstream?: { body: Buffer; isStream: boolean }) {
      if (recorded) return;
      recorded = true;
      const latencyMs = performance.now() - start;
      // Later, so the client gets the end of its answer first.
      setImmediate(() => {
        try {
          const text = upstream?.body.toString() ?? "";
          const isStream = upstream?.isStream ?? false;
          const { response, usage, failed } = readCompletion(text, isStream);
          // Some clients hang up as soon as they read [DONE], before the connection ends.
          if (error === CLIENT_CLOSED && isStream && /^data: ?\[DONE\]/m.test(text)) error = null;
          if (failed) error ??= { code: "provider_error", message: `${target.name} reported an error in its answer.` };

          const { systemPrompt, userPrompt, estimatedTokens } = readMessages(messages);
          const answered = upstream !== undefined && httpStatus !== undefined && httpStatus < 400;
          const tokens = { promptTokens: usage?.prompt_tokens ?? 0, completionTokens: usage?.completion_tokens ?? 0 };
          if (usage && target.envKey === "GEMINI_API_KEY") {
            // Google bills thinking as output, but only counts it in the total.
            tokens.completionTokens = Math.max(usage.completion_tokens, usage.total_tokens - usage.prompt_tokens);
          } else if (!usage && answered) {
            tokens.promptTokens = estimatedTokens;
            tokens.completionTokens = countTokens(response ?? "");
          }

          insertTrace(
            db,
            ingestTracePayloadSchema.parse({
              projectId,
              model,
              provider: target.name.toLowerCase(),
              startedAt,
              latencyMs,
              ...tokens,
              systemPrompt,
              userPrompt,
              // An error body is not an answer, and it can quote the key.
              response: answered ? response : null,
              error,
              metadata: {
                source: "proxy",
                stream: stream === true,
                ...(httpStatus !== undefined && { httpStatus }),
                ...(!usage && answered && { tokensEstimated: true }),
              },
            }),
          );
        } catch (error) {
          // Only the name: a database error quotes the prompt in its message.
          console.error(`The proxy could not record a trace (${error instanceof Error ? error.name : "unknown error"}).`);
        }
      });
    }

    let upstream: Response;
    try {
      // shortcut: fetch gives up after 300 s without headers or data, use a custom dispatcher if a model needs more.
      upstream = await fetch(`${target.url}/chat/completions`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${key}`,
          "content-type": "application/json",
          accept: c.req.header("accept") ?? "*/*",
        },
        body: requestBody,
        signal,
      });
    } catch (error) {
      if (signal.aborted) {
        record(CLIENT_CLOSED);
        throw new ApiHttpError(502, "PROVIDER_UNREACHABLE", CLIENT_CLOSED.message);
      }
      // The original error is dropped on purpose: for a malformed key, fetch quotes the key in its message.
      const timedOut = isTimeout(error);
      const message = timedOut
        ? `${target.name} did not answer in time.`
        : `The request to ${target.name} failed. Check your connection and the API key.`;
      const status = timedOut ? 504 : 502;
      record({ code: timedOut ? "timeout" : "provider_unreachable", message }, status);
      throw new ApiHttpError(status, timedOut ? "PROVIDER_TIMEOUT" : "PROVIDER_UNREACHABLE", message);
    }

    const { status } = upstream;
    const headers = new Headers([...upstream.headers].filter(([name]) => !DROPPED_HEADERS.test(name)));
    const isStream = headers.get("content-type")?.toLowerCase().startsWith("text/event-stream") ?? false;
    const httpFailure: ApiError | null = upstream.ok
      ? null
      : {
          code: status === 429 ? "rate_limited" : "provider_error",
          message: httpError({ name: target.name, envKey: clientKey ? "the key sent by the client" : target.envKey }, model, status),
        };
    // shortcut: keeps a copy of the whole answer until its end, read it as it comes if answers reach tens of MB.
    const received: Uint8Array[] = [];
    const finish = (error: ApiError | null) =>
      record(httpFailure ?? error, status, { body: Buffer.concat(received), isStream });

    if (!upstream.body) {
      finish(null);
      return new Response(null, { status, headers });
    }
    const reader = upstream.body.getReader();
    const body = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const { done, value } = await reader.read();
          if (done) {
            finish(null);
            controller.close();
          } else {
            received.push(value);
            controller.enqueue(value);
          }
        } catch (error) {
          const code = isTimeout(error) ? "timeout" : "provider_error";
          finish(signal.aborted ? CLIENT_CLOSED : { code, message: `${target.name} stopped before the end of its answer.` });
          // A new error: the HTTP server logs it.
          controller.error(new Error("The provider stopped before the end of its answer."));
        }
      },
      async cancel() {
        finish(CLIENT_CLOSED);
        // Stops the provider, so it stops billing.
        await reader.cancel();
      },
    });
    return new Response(body, { status, headers });
  });

  return routes;
}

/** fetch hides its own timeouts in the cause of a TypeError. */
const isTimeout = (error: unknown) =>
  /^UND_ERR_(HEADERS|BODY|CONNECT)_TIMEOUT$/.test(((error as Error)?.cause as { code?: string })?.code ?? "");
