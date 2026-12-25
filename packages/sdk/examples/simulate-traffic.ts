/**
 * Fills the dashboard with about 15 varied traces: `pnpm --filter @peek/sdk example`.
 * Everything is simulated: no AI provider is called and no key is needed. The answers, errors,
 * latencies and token counts below are made up, and each trace says so in its metadata.
 */
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import type { Trace } from "@peek/shared";
import { createPeekClient, type TraceInput } from "../src/index.ts";

const PROJECT = "my-ai-app";
const HOUR_MS = 3_600_000;
const endpoint = (process.env.PEEK_API_URL || "http://localhost:4242").replace(/\/+$/, "");

const runId = randomUUID();
const simulated = { source: "simulate-traffic", runId };

const SUPPORT = "You are a support agent for an online store. Answer in two sentences at most.";
const EXTRACT = "Extract the fields as JSON. Return only the JSON object.";

const MIGRATION_PLAN = `Here is a plan that keeps the application online during the whole migration.

1. Prepare. List the tables by size and by write rate, and note every query that relies on a behaviour specific to the current database. Agree on the acceptable replication lag and on who can call off the migration.
2. Copy. Create the target schema without its secondary indexes, copy the history in batches ordered by primary key, then build the indexes. Batches of 5,000 rows keep each transaction short.
3. Replicate. Stream the changes made since the start of the copy. Watch the lag for at least two full days, including a weekly peak.
4. Compare. Count the rows per table and per day, and compare checksums on a sample. Fix the cause of each difference rather than the rows themselves.
5. Switch the reads. Send 5% of the reads to the new database, then 50%, then all of them. Compare the latency at each step.
6. Switch the writes. Pause the writes for a few seconds, wait for the lag to reach zero, change the connection string, and resume.
7. Keep a way back. Replicate in the other direction for a week before you delete anything.

The riskiest step is the sixth: rehearse it on a copy of production, with the same people and the same commands.`;

// What the real clients would return or throw, after a short wait.

async function gemini(delayMs: number, text: string, promptTokenCount: number, candidatesTokenCount: number, thoughtsTokenCount = 0) {
  await sleep(delayMs);
  return {
    candidates: [{ content: { role: "model", parts: [{ text }] }, finishReason: "STOP" }],
    usageMetadata: { promptTokenCount, candidatesTokenCount, thoughtsTokenCount },
  };
}

async function chatCompletion(delayMs: number, content: string, prompt_tokens: number, completion_tokens: number) {
  await sleep(delayMs);
  return {
    object: "chat.completion",
    choices: [{ message: { role: "assistant", content }, finish_reason: "stop" }],
    usage: { prompt_tokens, completion_tokens },
  };
}

async function failing(delayMs: number, error: Error): Promise<never> {
  await sleep(delayMs);
  throw error;
}

const rateLimit = (message: string) => Object.assign(new Error(message), { status: 429 });

/** Calls made now, measured by `withPeek`. */
function liveCalls({ withPeek }: ReturnType<typeof createPeekClient>): Promise<unknown>[] {
  return [
    withPeek(
      {
        model: "gemini-3.5-flash-lite",
        provider: "google",
        systemPrompt: SUPPORT,
        userPrompt: "Can I return shoes I have worn once?",
        metadata: { ...simulated, feature: "support-chat", environment: "production", temperature: 0.2 },
      },
      () => gemini(320, "Yes, within 30 days if the soles show no wear. Start the return from your order page.", 34, 21),
    ),
    withPeek(
      {
        model: "openai/gpt-oss-20b",
        provider: "groq",
        systemPrompt: "Classify the message as bug, question or feedback. Answer with one word.",
        userPrompt: "The invoice PDF is blank when I download it from my phone.",
        metadata: { ...simulated, feature: "triage", environment: "production", temperature: 0 },
      },
      () => chatCompletion(140, "bug", 41, 1),
    ),
    withPeek(
      {
        model: "openai/gpt-oss-120b",
        provider: "groq",
        systemPrompt: EXTRACT,
        userPrompt: "Order 88412: 3 desk lamps, ship to 14 rue des Lilas, Lyon, before Friday.",
        metadata: { ...simulated, feature: "order-extraction", environment: "production", temperature: 0 },
      },
      () =>
        chatCompletion(
          410,
          '{"order":"88412","item":"desk lamp","quantity":3,"address":"14 rue des Lilas, Lyon","deadline":"Friday"}',
          47,
          36,
        ),
    ),
    withPeek(
      {
        model: "gpt-4o-mini",
        provider: "openai",
        userPrompt: "Translate to French: Your order has shipped.",
        metadata: { ...simulated, feature: "translation", environment: "staging" },
      },
      () => chatCompletion(560, "Votre commande a été expédiée.", 16, 9),
    ),
    withPeek(
      {
        model: "gemini-4-hydrogen",
        provider: "google",
        userPrompt: "A train leaves at 14:52 and arrives at 17:08. How long is the trip?",
        metadata: { ...simulated, feature: "assistant", environment: "staging", thinking: true },
      },
      () => gemini(980, "The trip takes 2 hours and 16 minutes.", 24, 13, 186),
    ),
    withPeek(
      {
        model: "gpt-4.1",
        provider: "openai",
        systemPrompt: SUPPORT,
        userPrompt: "Where is my refund?",
        metadata: { ...simulated, feature: "support-chat", environment: "production", temperature: 0.2 },
      },
      () => failing(120, rateLimit("429 Rate limit reached for gpt-4.1: 30000 tokens per minute. Try again in 8s.")),
    ),
    withPeek(
      {
        model: "gemini-3.8-flash",
        provider: "google",
        userPrompt: "Suggest a title for an article about slow database queries.",
        metadata: { ...simulated, feature: "titles", environment: "production", timeoutMs: 1500 },
      },
      () => failing(1500, new DOMException("The operation was aborted due to timeout", "TimeoutError")),
    ),
  ];
}

/** Calls from the last days, and long ones nobody should wait for, recorded by `logTrace`. */
const PAST_CALLS: (Omit<TraceInput, "startedAt"> & { hoursAgo: number })[] = [
  {
    hoursAgo: 3,
    model: "gpt-4.1",
    provider: "openai",
    systemPrompt: "You are a senior database engineer.",
    userPrompt: "Write a plan to migrate our orders database without downtime.",
    response: MIGRATION_PLAN,
    latencyMs: 14_820,
    inputTokens: 29,
    outputTokens: 274,
    metadata: { feature: "code-assistant", environment: "production", temperature: 0.4 },
  },
  {
    hoursAgo: 20,
    model: "openai/gpt-oss-120b",
    provider: "groq",
    userPrompt: "Summarize in one sentence: the export now runs in batches, which cut its memory use by half.",
    error: { code: "rate_limited", message: "429 Rate limit reached for openai/gpt-oss-120b. Try again in 21s." },
    latencyMs: 96,
    metadata: { feature: "summaries", environment: "production" },
  },
  {
    hoursAgo: 28,
    model: "gemini-3.8-flash",
    provider: "google",
    systemPrompt: "Summarize the report in three bullet points.",
    userPrompt: "Quarterly report: revenue grew 12%, support tickets fell 8%, and two launches moved to spring.",
    response: "- Revenue grew 12%.\n- Support tickets fell 8%.\n- Two launches moved to spring.",
    latencyMs: 6_340,
    inputTokens: 18_450,
    outputTokens: 742,
    metadata: { feature: "summaries", environment: "production", attachment: true, thinking: true },
  },
  {
    hoursAgo: 50,
    model: "gpt-4o-mini",
    provider: "openai",
    systemPrompt: SUPPORT,
    userPrompt: "Do you ship to Madagascar?",
    response: "Yes, delivery takes 8 to 12 working days. The shipping cost appears before you pay.",
    latencyMs: 890,
    inputTokens: 28,
    outputTokens: 19,
    metadata: { feature: "support-chat", environment: "production", temperature: 0.2 },
  },
  {
    hoursAgo: 74,
    model: "gpt-4.1",
    provider: "openai",
    userPrompt: "Review this 2,000-line pull request and list every risk.",
    error: { code: "timeout", message: "Request timed out." },
    latencyMs: 60_000,
    metadata: { feature: "code-review", environment: "staging" },
  },
  {
    hoursAgo: 98,
    model: "gemini-3.5-flash-lite",
    provider: "google",
    systemPrompt: EXTRACT,
    userPrompt: "Meeting with Hana Weiss on 4 March at 10:30, room B2.",
    response: '{"with":"Hana Weiss","date":"03-04","time":"10:30","room":"B2"}',
    latencyMs: 455,
    inputTokens: 33,
    outputTokens: 27,
    metadata: { feature: "calendar-extraction", environment: "production", temperature: 0 },
  },
  {
    hoursAgo: 121,
    model: "openai/gpt-oss-20b",
    provider: "groq",
    userPrompt: "Give me a regular expression for a French postal code.",
    response: "^\\d{5}$ matches the format. It does not check that the code exists.",
    latencyMs: 268,
    inputTokens: 15,
    outputTokens: 20,
    metadata: { feature: "code-assistant", environment: "staging" },
  },
  {
    hoursAgo: 140,
    model: "gpt-4o-mini",
    provider: "openai",
    userPrompt: "Write a one-line release note: search now ignores accents.",
    response: "Search now finds words with or without their accents.",
    latencyMs: 1_130,
    inputTokens: 17,
    outputTokens: 11,
    metadata: { feature: "release-notes", environment: "staging", temperature: 0.7 },
  },
];

async function get(path: string): Promise<any> {
  const response = await fetch(`${endpoint}${path}`, { signal: AbortSignal.timeout(3000) });
  if (!response.ok) throw new Error(`HTTP ${response.status} on ${path}`);
  return response.json();
}

/** The traces of this run that Peek really holds. The SDK sends in the background and never reports a loss. */
async function storedTraces(expected: number): Promise<Trace[]> {
  for (let attempt = 1; ; attempt++) {
    const traces: Trace[] = await get(`/api/traces?projectId=${PROJECT}`);
    const stored = traces.filter(({ metadata }) => metadata.runId === runId);
    if (stored.length >= expected || attempt === 20) return stored;
    await sleep(200);
  }
}

async function main() {
  const reachable = await get("/api/health").then(({ status }) => status === "ok").catch(() => false);
  if (!reachable) {
    console.error(`Peek does not answer at ${endpoint}. Start it with "pnpm dev" from the repository root, then try again.`);
    process.exitCode = 1;
    return;
  }

  const peek = createPeekClient({ project: PROJECT, endpoint, debug: true });
  const now = Date.now();
  for (const { hoursAgo, metadata, ...call } of PAST_CALLS) {
    peek.logTrace({
      ...call,
      startedAt: new Date(now - hoursAgo * HOUR_MS).toISOString(),
      metadata: { ...simulated, ...metadata },
    });
  }
  // Some of these calls fail on purpose.
  const live = await Promise.allSettled(liveCalls(peek));

  const sent = PAST_CALLS.length + live.length;
  const stored = await storedTraces(sent);
  const errors = stored.filter(({ status }) => status === "error").length;
  console.log(
    `${stored.length} of ${sent} simulated traces stored in "${PROJECT}": ${stored.length - errors} successes, ${errors} errors.`,
  );
  if (stored.length < sent) process.exitCode = 1;
}

main().catch((error) => {
  console.error(`Could not check the traces at ${endpoint}: ${error.message}`);
  process.exitCode = 1;
});
