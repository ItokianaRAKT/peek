import type { ModelInfo } from "@peek/shared";
import { z } from "zod";
import { ApiHttpError } from "./errors.ts";
import type { ModelRegistry } from "./model-registry.ts";

// Below the 120 s after which the dashboard gives up on a comparison.
const TIMEOUT_MS = 60_000;

type Prompt = { model: string; systemPrompt: string | null; prompt: string };
type Answer = { text: string; promptTokens: number; completionTokens: number };
type Parsed = Omit<Answer, "text"> & { text: string | null | undefined; stopReason: string | null | undefined };
/** An OpenAI-compatible API: `url` is the base of its `/chat/completions`. */
export type ChatTarget = { name: string; envKey: string; url: string };
type Provider = ChatTarget & {
  request: (prompt: Prompt, key: string) => { url: string; headers: Record<string, string>; body: object };
  parse: (body: unknown) => Parsed;
};

const chatSchema = z.object({
  choices: z.array(
    z.object({ message: z.object({ content: z.string().nullish() }), finish_reason: z.string().nullish() }),
  ),
  usage: z.object({ prompt_tokens: z.int().nonnegative(), completion_tokens: z.int().nonnegative() }),
});

/** Chat Completions format, shared by OpenAI and Groq. */
const chatProvider = (name: string, envKey: string, url: string): Provider => ({
  name,
  envKey,
  url,
  request: ({ model, systemPrompt, prompt }, key) => ({
    url: `${url}/chat/completions`,
    headers: { authorization: `Bearer ${key}` },
    body: {
      model,
      messages: [
        ...(systemPrompt ? [{ role: "system", content: systemPrompt }] : []),
        { role: "user", content: prompt },
      ],
    },
  }),
  parse: (body) => {
    const { choices, usage } = chatSchema.parse(body);
    return {
      text: choices[0]?.message.content,
      stopReason: choices[0]?.finish_reason,
      promptTokens: usage.prompt_tokens,
      completionTokens: usage.completion_tokens,
    };
  },
});

export const tokenCount = z.int().nonnegative().default(0);

const geminiSchema = z.object({
  candidates: z
    .array(
      z.object({
        content: z
          .object({
            parts: z.array(z.object({ text: z.string().default(""), thought: z.boolean().optional() })).default([]),
          })
          .optional(),
        finishReason: z.string().optional(),
      }),
    )
    .default([]),
  promptFeedback: z.object({ blockReason: z.string().optional() }).optional(),
  usageMetadata: z.object({
    promptTokenCount: tokenCount,
    candidatesTokenCount: tokenCount,
    thoughtsTokenCount: tokenCount,
  }),
});

export const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta";

const google: Provider = {
  name: "Google",
  envKey: "GEMINI_API_KEY",
  url: `${GEMINI_URL}/openai`,
  request: ({ model, systemPrompt, prompt }, key) => ({
    url: `${GEMINI_URL}/models/${encodeURIComponent(model)}:generateContent`,
    headers: { "x-goog-api-key": key },
    body: {
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      ...(systemPrompt && { systemInstruction: { parts: [{ text: systemPrompt }] } }),
    },
  }),
  parse: (body) => {
    const { candidates, promptFeedback, usageMetadata } = geminiSchema.parse(body);
    return {
      text: candidates[0]?.content?.parts
        .filter(({ thought }) => !thought)
        .map(({ text }) => text)
        .join(""),
      stopReason: promptFeedback?.blockReason ?? candidates[0]?.finishReason,
      promptTokens: usageMetadata.promptTokenCount,
      // Thinking is billed as output but counted apart.
      completionTokens: usageMetadata.candidatesTokenCount + usageMetadata.thoughtsTokenCount,
    };
  },
};

const openai = chatProvider("OpenAI", "OPENAI_API_KEY", "https://api.openai.com/v1");
const groq = chatProvider("Groq", "GROQ_API_KEY", "https://api.groq.com/openai/v1");
export const PROVIDERS: Record<ModelInfo["provider"], Provider> = { google, groq, openai };

async function findListedProvider(model: string, registry: ModelRegistry) {
  const listed = (await registry.list()).find(({ id }) => id === model);
  return listed && PROVIDERS[listed.provider];
}

/** The prefix decides first, so a common model never waits for the registry. */
async function findProvider(model: string, registry: ModelRegistry) {
  if (model.startsWith("gemini-")) return google;
  if (/^(gpt-|o\d)/.test(model)) return openai;
  if (model.startsWith("llama-") || model.startsWith("openai/gpt-oss-")) return groq;
  return findListedProvider(model, registry);
}

/** Where the proxy sends a model. Throws when `PEEK_PROXY_TARGET_URL` is not a web address. */
export async function findProxyTarget(model: string, registry: ModelRegistry): Promise<ChatTarget> {
  if (model.startsWith("gemini-")) return google;
  if (model.startsWith("llama-") || model.startsWith("mixtral-")) return groq;
  const url = process.env.PEEK_PROXY_TARGET_URL?.trim().replace(/\/+$/, "");
  // Without a custom target, gpt-oss goes to Groq: OpenAI's own API does not serve it.
  if (!url) {
    if (model.startsWith("openai/gpt-oss-")) return groq;
    return /^(gpt-|o\d)/.test(model) ? openai : ((await findListedProvider(model, registry)) ?? openai);
  }
  if (url === openai.url) return openai;
  if (!/^https?:/i.test(url) || !URL.canParse(url)) {
    throw new ApiHttpError(500, "INVALID_CONFIGURATION", "PEEK_PROXY_TARGET_URL is not a valid http(s) URL.");
  }
  return { name: new URL(url).hostname, envKey: openai.envKey, url };
}

/** Its message is shown to the user: never put a key or a provider's response body in it. */
export class ProviderError extends Error {}

/** `envKey` names the key to check. */
export function httpError({ name, envKey }: Pick<ChatTarget, "name" | "envKey">, model: string, status: number) {
  if (status === 401 || status === 403) return `${name} refused the API key. Check ${envKey}.`;
  if (status === 404) return `${name} does not offer the model "${model}" to this account.`;
  if (status === 429) return `${name} rate limit or quota reached. Try again later.`;
  if (status === 503) return `${name} is overloaded for the model "${model}". Try again later, or use another model.`;
  if (status === 400) return `${name} rejected the request (HTTP 400). Check the prompt, the model and ${envKey}.`;
  return `${name} answered with HTTP ${status}.`;
}

/** Rough average of four characters per token. */
export const countTokens = (text: string) => Math.ceil(text.length / 4);

async function simulate({ name, envKey }: Provider, { model, systemPrompt, prompt }: Prompt): Promise<Answer> {
  const text = `[Simulated answer] ${name} was not called for ${model}, because ${envKey} is not set. Add it to apps/server/.env and restart the server to get a real answer. The latency, tokens and cost shown here are simulated too.`;
  const completionTokens = countTokens(text);
  const delayMs = (300 + completionTokens * 6) * (0.8 + Math.random() * 0.6);
  await new Promise((resolve) => setTimeout(resolve, delayMs));
  return { text, promptTokens: countTokens((systemPrompt ?? "") + prompt), completionTokens };
}

/** Asks the model's provider, or simulates an answer when its key is missing. Only throws `ProviderError`. */
export async function askModel(prompt: Prompt, registry: ModelRegistry): Promise<Answer> {
  const provider = await findProvider(prompt.model, registry);
  if (!provider) throw new ProviderError(`No known provider for the model "${prompt.model}".`);
  const { name, envKey } = provider;
  const key = process.env[envKey];
  if (!key) return simulate(provider, prompt);

  const { url, headers, body } = provider.request(prompt, key);
  let parsed: Parsed;
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new ProviderError(httpError(provider, prompt.model, response.status));
    parsed = provider.parse(await response.json());
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new ProviderError(`${name} did not answer within ${TIMEOUT_MS / 1000} s.`);
    }
    if (error instanceof SyntaxError || error instanceof z.ZodError) {
      throw new ProviderError(`${name} sent a response Peek cannot read.`);
    }
    // The original error is dropped on purpose: for a malformed key, fetch quotes the key in its message.
    throw new ProviderError(`The request to ${name} failed. Check your connection and ${envKey}.`);
  }
  const { text, stopReason, promptTokens, completionTokens } = parsed;
  if (!text) throw new ProviderError(`${name} returned no text${stopReason ? ` (${stopReason})` : ""}.`);
  return { text, promptTokens, completionTokens };
}
