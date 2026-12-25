import type { IngestTracePayload } from "@peek/shared";
import { describeError, readResult, type RawOutput } from "./extract.ts";

export type PeekClientOptions = {
  /** Project id. The server creates the project when it is unknown. */
  project: string;
  /** Peek server URL. Defaults to `PEEK_API_URL`, then `http://localhost:4242`. */
  endpoint?: string;
  enabled?: boolean;
  /** Time after which sending a trace is given up. */
  timeoutMs?: number;
  /** Prints why a trace was not recorded. Never prints prompts or answers. */
  debug?: boolean;
};

export type TraceInput = Omit<IngestTracePayload, "projectId" | "promptTokens" | "completionTokens"> & {
  inputTokens?: number;
  outputTokens?: number;
};

export type CallMeta<T> = Pick<TraceInput, "model" | "provider" | "userPrompt" | "systemPrompt" | "metadata"> & {
  /** Reads the answer and the tokens from a result whose shape Peek does not know. */
  extract?: (result: T) => { response?: string | null; inputTokens?: number; outputTokens?: number };
};

export type PeekClient = {
  /**
   * Runs an AI call and records it. Returns its result, or rethrows its error, unchanged.
   * A stream is recorded when it opens, without answer or tokens.
   */
  withPeek: <T>(meta: CallMeta<T>, fn: () => PromiseLike<T>) => Promise<T>;
  /** Records a call from data you already have. */
  logTrace: (trace: TraceInput) => void;
};

/** The server refuses a trace whose token counts are not non-negative integers. */
function toTokenCount(value: unknown) {
  const count = typeof value === "number" ? Math.round(value) : 0;
  return Number.isSafeInteger(count) && count > 0 ? count : 0;
}

/**
 * Traces are sent in the background and never throw, whatever happens to Peek.
 * `process.exit()` loses the traces still being sent; a normal exit waits for them.
 */
export function createPeekClient({
  project,
  endpoint = process.env.PEEK_API_URL || "http://localhost:4242",
  enabled = true,
  timeoutMs = 3000,
  debug = false,
}: PeekClientOptions): PeekClient {
  function warn(message: string) {
    if (debug) console.warn(`[peek] ${message}`);
  }

  async function send({ inputTokens, outputTokens, ...trace }: TraceInput) {
    const payload: IngestTracePayload = {
      ...trace,
      projectId: project,
      promptTokens: toTokenCount(inputTokens),
      completionTokens: toTokenCount(outputTokens),
    };
    const response = await fetch(`${endpoint.replace(/\/+$/, "")}/api/ingest`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });
    // Read even on success, to free the connection.
    const body = await response.text();
    if (!response.ok) throw new Error(`HTTP ${response.status}${serverMessage(body)}`);
  }

  /** Runs a recording task on its own: nothing it throws, now or later, reaches the host application. */
  function inBackground(task: () => Promise<void>) {
    task()
      .catch((error) => warn(`Trace not recorded: ${error.message}${error.cause?.code ? ` (${error.cause.code})` : ""}`))
      .catch(() => {});
  }

  async function read<T>(extract: CallMeta<T>["extract"], result: T): Promise<RawOutput> {
    try {
      // Awaited in case an untyped caller passes an async function, whose rejection would escape.
      return extract ? ((await extract(result)) ?? {}) : readResult(result);
    } catch {
      // Not the error itself: a parsing error quotes the answer.
      warn("Could not read the answer and tokens from the result. The trace is sent without them.");
      return {};
    }
  }

  function record<T>(meta: CallMeta<T>, startedAt: string, latencyMs: number, outcome: { result: T } | { thrown: unknown }) {
    inBackground(async () => {
      const { extract, model, provider, userPrompt, systemPrompt, metadata } = meta;
      const failed = "thrown" in outcome;
      const output = failed ? {} : await read(extract, outcome.result);
      await send({
        model,
        provider,
        userPrompt,
        systemPrompt,
        metadata,
        startedAt,
        latencyMs,
        response: typeof output.response === "string" ? output.response : null,
        error: failed ? describeError(outcome.thrown) : null,
        inputTokens: output.inputTokens as number | undefined,
        outputTokens: output.outputTokens as number | undefined,
      });
    });
  }

  return {
    async withPeek(meta, fn) {
      if (!enabled) return fn();
      const startedAt = new Date().toISOString();
      const start = performance.now();
      try {
        const result = await fn();
        record(meta, startedAt, performance.now() - start, { result });
        return result;
      } catch (thrown) {
        record(meta, startedAt, performance.now() - start, { thrown });
        throw thrown;
      }
    },
    logTrace(trace) {
      if (enabled) inBackground(() => send(trace));
    },
  };
}

/** The message of a Peek error body. Any other body is ignored: it may come from another server. */
function serverMessage(body: string): string {
  try {
    const { code, message } = JSON.parse(body);
    return code && message ? ` ${code}: ${message}` : "";
  } catch {
    return "";
  }
}
