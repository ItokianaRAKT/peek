import { calculateCost, type ApiError, type Trace } from "@peek/shared";
import type { Db } from "./client.ts";
import { projects, traces } from "./schema.ts";

const HOUR_MS = 3_600_000;
const PROJECT_ID = "my-ai-app";

type Example = {
  hoursAgo: number;
  model: string;
  provider: "google" | "groq" | "openai";
  latencyMs: number;
  system: string | null;
  user: string;
  metadata: Trace["metadata"];
} & ({ response: string } | { error: ApiError });

const SUPPORT = "You are a support agent for an online store. Answer in two sentences at most.";
const EXTRACT = "Extract the fields as JSON. Return only the JSON object.";

const EXAMPLES: Example[] = [
  {
    hoursAgo: 1,
    model: "gemini-3.5-flash-lite",
    provider: "google",
    latencyMs: 612,
    system: SUPPORT,
    user: "My parcel was due yesterday and tracking has not moved. What should I do?",
    response: "Sorry about the delay. If tracking has not moved by tomorrow evening, reply here and we will send a replacement.",
    metadata: { feature: "support-chat", environment: "production", temperature: 0.2 },
  },
  {
    hoursAgo: 5,
    model: "openai/gpt-oss-120b",
    provider: "groq",
    latencyMs: 438,
    system: EXTRACT,
    user: "Invoice INV-2041 from Atelier Nord, total 1,280.50 EUR, due 15 January.",
    response: '{"number":"INV-2041","supplier":"Atelier Nord","total":1280.5,"currency":"EUR","dueDate":"01-15"}',
    metadata: { feature: "invoice-extraction", environment: "production", temperature: 0 },
  },
  {
    hoursAgo: 9,
    model: "gpt-6-luna",
    provider: "openai",
    latencyMs: 905,
    system: null,
    user: "Write a one-line release note: the dashboard now filters traces by model.",
    response: "You can now filter traces by model in the dashboard.",
    metadata: { feature: "release-notes", environment: "staging", temperature: 0.7 },
  },
  {
    hoursAgo: 26,
    model: "gpt-4o-mini",
    provider: "openai",
    latencyMs: 214,
    system: SUPPORT,
    user: "Can I change the delivery address after ordering?",
    error: { code: "rate_limited", message: "429: rate limit reached for this model. Retry in 12 s." },
    metadata: { feature: "support-chat", environment: "production", temperature: 0.2 },
  },
  {
    hoursAgo: 31,
    model: "gemini-3.8-flash",
    provider: "google",
    latencyMs: 1184,
    system: "Summarize the text in one sentence.",
    user: "The team moved the nightly export to 02:00 UTC because the previous slot overlapped with backups and doubled the run time.",
    response: "The nightly export now runs at 02:00 UTC to avoid overlapping with backups.",
    metadata: { feature: "summaries", environment: "production", stream: true },
  },
  {
    hoursAgo: 53,
    model: "openai/gpt-oss-20b",
    provider: "groq",
    latencyMs: 367,
    system: "Classify the message as bug, question or feedback. Answer with one word.",
    user: "The export button does nothing on Safari.",
    response: "bug",
    metadata: { feature: "triage", environment: "production", temperature: 0 },
  },
  {
    hoursAgo: 77,
    model: "gpt-6-luna",
    provider: "openai",
    latencyMs: 1322,
    system: "You are a senior SQL reviewer. Be brief.",
    user: "Why is this slow? SELECT * FROM orders WHERE lower(email) = 'a@example.com';",
    response: "lower(email) prevents SQLite from using an index on email. Create an index on the expression lower(email), and select only the columns you need.",
    metadata: { feature: "code-assistant", environment: "staging", temperature: 0.2 },
  },
  {
    hoursAgo: 102,
    model: "gemini-3.5-flash-lite",
    provider: "google",
    latencyMs: 30_000,
    system: "Summarize the text in one sentence.",
    user: "Summarize the attached meeting transcript and list every decision.",
    error: { code: "timeout", message: "The provider did not answer within 30 s." },
    metadata: { feature: "summaries", environment: "production", stream: true },
  },
  {
    hoursAgo: 140,
    model: "openai/gpt-oss-120b",
    provider: "groq",
    latencyMs: 521,
    system: null,
    user: "Translate to French: Your subscription renews on the first day of each month.",
    response: "Votre abonnement est renouvelé le premier jour de chaque mois.",
    metadata: { feature: "translation", environment: "production", temperature: 0 },
  },
  {
    hoursAgo: 180,
    model: "gpt-4o-mini",
    provider: "openai",
    latencyMs: 1046,
    system: SUPPORT,
    user: "How long do refunds take?",
    response: "Refunds reach your account within 5 business days after we receive the item. You will get an email when it is issued.",
    metadata: { feature: "support-chat", environment: "production", temperature: 0.2 },
  },
  {
    hoursAgo: 207,
    model: "openai/gpt-oss-20b",
    provider: "groq",
    latencyMs: 402,
    system: EXTRACT,
    user: "Contact: Lina Moreau, lina@example.com, prefers calls after 4 pm.",
    response: '{"name":"Lina Moreau","email":"lina@example.com","preference":"calls after 4 pm"}',
    metadata: { feature: "contact-extraction", environment: "staging", temperature: 0 },
  },
  {
    hoursAgo: 236,
    model: "gemini-3.8-flash",
    provider: "google",
    latencyMs: 873,
    system: null,
    user: "Suggest three names for an internal tool that monitors AI calls.",
    response: "Lookout, Tracebook, Callwatch.",
    metadata: { feature: "brainstorm", environment: "staging", temperature: 0.7 },
  },
];

/** Rough average of four characters per token. */
const countTokens = (text: string | null) => Math.ceil((text?.length ?? 0) / 4);

/** Adds the default project and its example traces, only to a database without any project. */
export function seed(db: Db) {
  const now = Date.now();
  db.transaction((tx) => {
    if (tx.select().from(projects).limit(1).get()) return;
    tx.insert(projects).values({ id: PROJECT_ID, name: "My AI App" }).run();
    tx.insert(traces)
      .values(
        EXAMPLES.map((example, index) => {
          const response = "response" in example ? example.response : null;
          const promptTokens = countTokens(example.system) + countTokens(example.user);
          const completionTokens = countTokens(response);
          return {
            id: `tr_example_${String(index + 1).padStart(2, "0")}`,
            projectId: PROJECT_ID,
            status: response === null ? ("error" as const) : ("success" as const),
            model: example.model,
            provider: example.provider,
            startedAt: new Date(now - example.hoursAgo * HOUR_MS).toISOString(),
            latencyMs: example.latencyMs,
            promptTokens,
            completionTokens,
            costUsd: calculateCost(example.model, promptTokens, completionTokens),
            systemPrompt: example.system,
            userPrompt: example.user,
            response,
            error: "error" in example ? example.error : null,
            metadata: example.metadata,
          };
        }),
      )
      .run();
  });
}
