import type { ApiError } from "@peek/shared";

/** What a trace keeps from a result. Unchecked: it comes from outside, `index.ts` cleans it. */
export type RawOutput = { response?: unknown; inputTokens?: unknown; outputTokens?: unknown };

const sum = (...counts: unknown[]) =>
  counts.reduce<number>((total, count) => total + (typeof count === "number" ? count : 0), 0);

const joinText = (parts: any[] | undefined) => parts?.map(({ text }) => text ?? "").join("");

/**
 * Reads the text and the tokens from the usual result shapes. Unknown shapes and streams give an empty object.
 * Input tokens include cached ones and output tokens include thinking, as in `apps/server/src/providers.ts`.
 * shortcut: cached tokens are priced like the others, split them when `calculateCost` knows cache prices.
 */
export function readResult(result: unknown): RawOutput {
  if (typeof result === "string") return { response: result };
  if (typeof result !== "object" || result === null) return {};
  // Must stay first: on an AI SDK stream, merely reading `text` or `usage` consumes it.
  if (Symbol.asyncIterator in result || "textStream" in result) return {};

  const r = result as any;

  // Gemini generateContent. Its `text` getter can print warnings, so the parts are read instead.
  if (r.candidates || r.usageMetadata) {
    const usage = r.usageMetadata;
    return {
      response: joinText(r.candidates?.[0]?.content?.parts?.filter((part: any) => !part.thought)),
      inputTokens: sum(usage?.promptTokenCount, usage?.toolUsePromptTokenCount),
      outputTokens: sum(usage?.candidatesTokenCount, usage?.thoughtsTokenCount),
    };
  }

  // OpenAI Chat Completions, also used by Groq.
  if (Array.isArray(r.choices)) {
    return {
      response: r.choices[0]?.message?.content,
      inputTokens: r.usage?.prompt_tokens,
      outputTokens: r.usage?.completion_tokens,
    };
  }

  // OpenAI Responses.
  if (r.object === "response") {
    return {
      response: joinText(
        r.output?.flatMap((item: any) => item.content ?? []).filter((part: any) => part.type === "output_text"),
      ),
      inputTokens: r.usage?.input_tokens,
      outputTokens: r.usage?.output_tokens,
    };
  }

  // Anthropic Messages, the only one to count cached input apart.
  if (r.type === "message" && Array.isArray(r.content)) {
    const usage = r.usage;
    return {
      response: joinText(r.content.filter((block: any) => block.type === "text")),
      inputTokens: sum(usage?.input_tokens, usage?.cache_creation_input_tokens, usage?.cache_read_input_tokens),
      outputTokens: usage?.output_tokens,
    };
  }

  // Vercel AI SDK, or a plain { text, inputTokens, outputTokens }.
  // Before AI SDK 7, `usage` only covers the last step and `totalUsage` covers them all.
  const usage = r.totalUsage ?? r.usage ?? r;
  const isObjectResult = r.text === undefined && r.usage && typeof r.object === "object";
  return {
    response: isObjectResult ? JSON.stringify(r.object) : r.text,
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
  };
}

/** Turns anything thrown into a trace error, with the codes used by the example traces. */
export function describeError(thrown: unknown): ApiError {
  const error = thrown as any;
  // After its retries, the AI SDK throws a RetryError that wraps the provider's error.
  const cause = error?.lastError ?? error;
  const message = typeof error?.message === "string" ? error.message : String(error);
  return { code: errorCode(cause), message };
}

function errorCode(error: any): string {
  if ((error?.status ?? error?.statusCode) === 429) return "rate_limited";
  // The OpenAI and Anthropic SDKs leave `name` to "Error" on their timeout class.
  if (error?.name === "TimeoutError" || error?.constructor?.name === "APIConnectionTimeoutError") return "timeout";
  return typeof error?.code === "string" && error.code ? error.code : "unknown_error";
}
