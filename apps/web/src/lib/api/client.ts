import type { z } from "zod";
import { env } from "../env.ts";
import { apiErrorSchema } from "../schemas/api-error.ts";

const DEFAULT_TIMEOUT_MS = 10_000;

export class ApiRequestError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "ApiRequestError";
    this.code = code;
  }
}

type FetchApiOptions = {
  method?: "GET" | "POST";
  query?: Record<string, string | undefined>;
  body?: unknown;
  signal?: AbortSignal;
  timeoutMs?: number;
};

/** Calls the Peek server and validates the response. Throws `ApiRequestError`. */
export async function fetchApi<T extends z.ZodType>(
  path: string,
  schema: T,
  { method = "GET", query = {}, body, signal, timeoutMs = DEFAULT_TIMEOUT_MS }: FetchApiOptions = {},
): Promise<z.infer<T>> {
  const url = new URL(path, env.NEXT_PUBLIC_PEEK_API_URL);
  for (const [name, value] of Object.entries(query)) {
    if (value) url.searchParams.set(name, value);
  }

  const timeout = AbortSignal.timeout(timeoutMs);
  let ok: boolean;
  let status: number;
  let text: string;
  try {
    const response = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    ({ ok, status } = response);
    text = await response.text();
  } catch (error) {
    if (signal?.aborted) throw error;
    if (timeout.aborted) {
      throw new ApiRequestError("timeout", `The server did not answer within ${timeoutMs / 1000} s.`);
    }
    throw new ApiRequestError("network_error", `Could not reach the server at ${url.origin}.`);
  }

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }

  if (!ok) {
    const parsed = apiErrorSchema.safeParse(json);
    throw parsed.success
      ? new ApiRequestError(parsed.data.code, parsed.data.message)
      : new ApiRequestError("http_error", `The server answered with status ${status}.`);
  }

  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    console.error(`Invalid response from ${path}`, parsed.error);
    throw new ApiRequestError("invalid_response", "The server sent a response in an unexpected format.");
  }
  return parsed.data;
}
