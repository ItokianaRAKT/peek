import assert from "node:assert/strict";
import { test } from "node:test";
import { describeError, readResult } from "./extract.ts";

const SHAPES: [name: string, result: unknown, response: unknown, inputTokens: unknown, outputTokens: unknown][] = [
  ["plain string", "Hi", "Hi", undefined, undefined],
  [
    "Gemini, with thinking and tool tokens",
    {
      candidates: [{ content: { parts: [{ text: "Let me think.", thought: true }, { text: "Hel" }, { text: "lo" }] } }],
      usageMetadata: {
        promptTokenCount: 10,
        toolUsePromptTokenCount: 5,
        cachedContentTokenCount: 4,
        candidatesTokenCount: 2,
        thoughtsTokenCount: 7,
      },
    },
    "Hello",
    15,
    9,
  ],
  [
    "Gemini, blocked prompt",
    { promptFeedback: { blockReason: "SAFETY" }, usageMetadata: { promptTokenCount: 10 } },
    undefined,
    10,
    0,
  ],
  [
    "Chat Completions, cached and reasoning tokens already counted",
    {
      object: "chat.completion",
      choices: [{ message: { role: "assistant", content: "Hello" } }],
      usage: {
        prompt_tokens: 12,
        prompt_tokens_details: { cached_tokens: 8 },
        completion_tokens: 6,
        completion_tokens_details: { reasoning_tokens: 4 },
      },
    },
    "Hello",
    12,
    6,
  ],
  ["Chat Completions, tool call without text", { choices: [{ message: { content: null } }] }, null, undefined, undefined],
  [
    "OpenAI Responses, with a reasoning item",
    {
      object: "response",
      output: [
        { type: "reasoning", summary: [] },
        { type: "message", content: [{ type: "output_text", text: "Hel" }, { type: "output_text", text: "lo" }] },
      ],
      usage: { input_tokens: 12, output_tokens: 6 },
    },
    "Hello",
    12,
    6,
  ],
  [
    "Anthropic, with thinking and cached input",
    {
      type: "message",
      content: [{ type: "thinking", thinking: "Let me think." }, { type: "text", text: "Hello" }],
      usage: { input_tokens: 3, cache_creation_input_tokens: 20, cache_read_input_tokens: 100, output_tokens: 6 },
    },
    "Hello",
    123,
    6,
  ],
  [
    "AI SDK generateText, all steps",
    { text: "Hello", usage: { inputTokens: 1, outputTokens: 1 }, totalUsage: { inputTokens: 12, outputTokens: 6 } },
    "Hello",
    12,
    6,
  ],
  [
    "AI SDK generateObject",
    { object: { city: "Paris" }, usage: { inputTokens: 12, outputTokens: 6 } },
    '{"city":"Paris"}',
    12,
    6,
  ],
  ["plain object", { text: "Hello", inputTokens: 12, outputTokens: 6 }, "Hello", 12, 6],
  ["unknown shape", { data: [1, 2] }, undefined, undefined, undefined],
  ["nothing", undefined, undefined, undefined, undefined],
];

for (const [name, result, ...expected] of SHAPES) {
  test(`readResult: ${name}`, () => {
    const { response, inputTokens, outputTokens } = readResult(result);
    assert.deepEqual([response, inputTokens, outputTokens], expected);
  });
}

test("readResult never touches a stream", () => {
  const touched = () => assert.fail("The stream was read.");
  const iterable = { [Symbol.asyncIterator]: touched };
  const aiSdkStream = Object.defineProperties(
    {},
    Object.fromEntries(["textStream", "text", "usage", "totalUsage"].map((key) => [key, { get: touched }])),
  );
  assert.deepEqual(readResult(iterable), {});
  assert.deepEqual(readResult(aiSdkStream), {});
});

test("describeError picks a code and keeps the message", () => {
  class APIConnectionTimeoutError extends Error {}
  const cases: [thrown: unknown, code: string, message: string][] = [
    [Object.assign(new Error("Slow down."), { status: 429, code: "rate_limit_exceeded" }), "rate_limited", "Slow down."],
    [Object.assign(new Error("Slow down."), { statusCode: 429 }), "rate_limited", "Slow down."],
    [
      Object.assign(new Error("Failed after 3 attempts."), { lastError: { statusCode: 429 } }),
      "rate_limited",
      "Failed after 3 attempts.",
    ],
    [new DOMException("Too long.", "TimeoutError"), "timeout", "Too long."],
    [new APIConnectionTimeoutError("Request timed out."), "timeout", "Request timed out."],
    [Object.assign(new Error("No host."), { code: "ENOTFOUND" }), "ENOTFOUND", "No host."],
    [new Error("Oops."), "unknown_error", "Oops."],
    ["Oops.", "unknown_error", "Oops."],
    [undefined, "unknown_error", "undefined"],
  ];
  for (const [thrown, code, message] of cases) assert.deepEqual(describeError(thrown), { code, message });
});
