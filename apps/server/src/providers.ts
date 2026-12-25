import { z } from "zod";

// Below the 120 s after which the dashboard gives up on a comparison.
const TIMEOUT_MS = 60_000;

type Prompt = { model: string; systemPrompt: string | null; prompt: string };
type Answer = { text: string; promptTokens: number; completionTokens: number };
type Parsed = Omit<Answer, "text"> & { text: string | null | undefined; stopReason: string | null | undefined };
type Provider = {
  name: string;
  envKey: string;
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
const chatProvider = (name: string, envKey: string, baseUrl: string): Provider => ({
  name,
  envKey,
  request: ({ model, systemPrompt, prompt }, key) => ({
    url: `${baseUrl}/chat/completions`,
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

const tokenCount = z.int().nonnegative().default(0);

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

const google: Provider = {
  name: "Google",
  envKey: "GEMINI_API_KEY",
  request: ({ model, systemPrompt, prompt }, key) => ({
    url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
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

function findProvider(model: string) {
  if (model.startsWith("gemini-")) return google;
  if (model.startsWith("gpt-")) return openai;
  if (model.startsWith("llama-") || model.startsWith("openai/gpt-oss-")) return groq;
}

/** Names used in Peek that differ from the provider's. */
const PROVIDER_MODEL_IDS = new Map([["llama-3.3-70b", "llama-3.3-70b-versatile"]]);

/** Its message is shown to the user: never put a key or a provider's response body in it. */
export class ProviderError extends Error {}

function httpError({ name, envKey }: Provider, model: string, status: number) {
  if (status === 401 || status === 403) return `${name} refused the API key. Check ${envKey}.`;
  if (status === 404) return `${name} does not offer the model "${model}" to this account.`;
  if (status === 429) return `${name} rate limit or quota reached. Try again later.`;
  if (status === 400) return `${name} rejected the request (HTTP 400). Check the prompt, the model and ${envKey}.`;
  return `${name} answered with HTTP ${status}.`;
}

/** Rough average of four characters per token. */
const countTokens = (text: string) => Math.ceil(text.length / 4);

async function simulate({ name, envKey }: Provider, { model, systemPrompt, prompt }: Prompt): Promise<Answer> {
  const text = `[Simulated answer] ${name} was not called for ${model}, because ${envKey} is not set. Add it to apps/server/.env and restart the server to get a real answer. The latency, tokens and cost shown here are simulated too.`;
  const completionTokens = countTokens(text);
  const delayMs = (300 + completionTokens * 6) * (0.8 + Math.random() * 0.6);
  await new Promise((resolve) => setTimeout(resolve, delayMs));
  return { text, promptTokens: countTokens((systemPrompt ?? "") + prompt), completionTokens };
}

/** Asks the model's provider, or simulates an answer when its key is missing. Only throws `ProviderError`. */
export async function askModel(prompt: Prompt): Promise<Answer> {
  const provider = findProvider(prompt.model);
  if (!provider) throw new ProviderError(`No known provider for the model "${prompt.model}".`);
  const { name, envKey } = provider;
  const key = process.env[envKey];
  if (!key) return simulate(provider, prompt);

  const model = PROVIDER_MODEL_IDS.get(prompt.model) ?? prompt.model;
  const { url, headers, body } = provider.request({ ...prompt, model }, key);
  let parsed: Parsed;
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new ProviderError(httpError(provider, model, response.status));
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
