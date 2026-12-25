import { FALLBACK_MODELS, isPricingKnown, type ModelInfo } from "@peek/shared";
import { z } from "zod";
import { GEMINI_URL, PROVIDERS } from "./providers.ts";

const TTL_MS = 60 * 60_000;
/** After a provider failed, so its real list comes back soon. */
const RETRY_MS = 60_000;
// Below the 10 s after which the dashboard gives up, above the 5 s that index.ts gives to each address.
const TIMEOUT_MS = 8000;

type ProviderId = ModelInfo["provider"];
type Source = {
  url: string;
  headers: (key: string) => Record<string, string>;
  /** Keeps only the models that can chat. */
  parse: (body: unknown) => Pick<ModelInfo, "id" | "name">[];
};

const googleSchema = z.object({
  models: z.array(
    z.object({
      name: z.string(),
      displayName: z.string().optional(),
      supportedGenerationMethods: z.array(z.string()).default([]),
    }),
  ),
});

const openAiSchema = z.object({ data: z.array(z.object({ id: z.string(), active: z.boolean().optional() })) });

/** OpenAI's format, shared by Groq. */
const openAiSource = (provider: ProviderId, canChat: (id: string) => boolean): Source => ({
  url: `${PROVIDERS[provider].url}/models`,
  headers: (key) => ({ authorization: `Bearer ${key}` }),
  parse: (body) =>
    openAiSchema
      .parse(body)
      .data.filter(({ id, active }) => active !== false && canChat(id))
      .map(({ id }) => ({ id, name: id }))
      // Groq's order changes at each request.
      .sort((a, b) => a.id.localeCompare(b.id)),
});

const SOURCES: Record<ProviderId, Source> = {
  google: {
    url: `${GEMINI_URL}/models?pageSize=1000`,
    headers: (key) => ({ "x-goog-api-key": key }),
    parse: (body) =>
      googleSchema
        .parse(body)
        .models.filter(({ supportedGenerationMethods }) => supportedGenerationMethods.includes("generateContent"))
        .map(({ name, displayName }) => {
          const id = name.replace(/^models\//, "");
          return { id, name: displayName || id };
        }),
  },
  // Orpheus is a speech model too.
  groq: openAiSource("groq", (id) => !/whisper|tts|orpheus/i.test(id)),
  // The API does not say what a model can do. Codex, deep research and pro models only work with /v1/responses.
  openai: openAiSource(
    "openai",
    (id) =>
      /^(gpt-|o\d)/.test(id) &&
      !/image|audio|realtime|transcribe|tts|instruct|codex|deep-research|-pro(-|$)/.test(id),
  ),
};

/** Falls back to the static list. `failed` is false without a key: there is nothing to retry. */
async function loadProvider(provider: ProviderId): Promise<{ models: ModelInfo[]; failed: boolean }> {
  const fallback = FALLBACK_MODELS.filter((model) => model.provider === provider);
  const key = process.env[PROVIDERS[provider].envKey];
  if (!key) return { models: fallback, failed: false };
  const { url, headers, parse } = SOURCES[provider];
  try {
    const response = await fetch(url, { headers: headers(key), signal: AbortSignal.timeout(TIMEOUT_MS) });
    const found = response.ok ? parse(await response.json()) : [];
    if (found.length === 0) return { models: fallback, failed: true };
    return { models: found.map((model) => ({ ...model, provider, pricingKnown: isPricingKnown(model.id) })), failed: false };
  } catch {
    // Not logged on purpose: for a malformed key, fetch quotes the key in its message.
    return { models: fallback, failed: true };
  }
}

export type ModelRegistry = ReturnType<typeof createModelRegistry>;

/** The models of every provider, kept in memory for an hour. Never throws. */
export function createModelRegistry() {
  let cache: { models: ModelInfo[]; expiresAt: number } | undefined;
  let loading: Promise<ModelInfo[]> | undefined;

  async function load() {
    const loaded = await Promise.all([loadProvider("google"), loadProvider("groq"), loadProvider("openai")]);
    const models = loaded.flatMap((provider) => provider.models);
    const ttl = loaded.some(({ failed }) => failed) ? RETRY_MS : TTL_MS;
    cache = { models, expiresAt: Date.now() + ttl };
    return models;
  }

  /** Ignores the cache, but joins a load that is already running. */
  const refresh = () => (loading ??= load().finally(() => (loading = undefined)));

  const list = async () => (cache && Date.now() < cache.expiresAt ? cache.models : refresh());

  return { list, refresh };
}
