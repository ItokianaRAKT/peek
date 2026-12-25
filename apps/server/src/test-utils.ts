import assert from "node:assert/strict";
import { mock } from "node:test";

export async function assertError(response: Response, status: number, code: string) {
  assert.equal(response.status, status);
  const body = await response.json();
  assert.deepEqual(Object.keys(body), ["code", "message"]);
  assert.equal(body.code, code);
  return body;
}

export const jsonPost = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

type ModelList = (string | object)[] | Response | Error;

const openAiList = (models: ModelList) =>
  Array.isArray(models)
    ? Response.json({ data: models.map((model) => (typeof model === "string" ? { id: model } : model)) })
    : models;

/** Replaces the network with the providers' lists of models. Any other call goes to `answer`. */
export function stubModelLists(
  lists: { google?: Response | Error; groq?: ModelList; openai?: ModelList } = {},
  answer: (url: string) => Response = (url) => assert.fail(`Unexpected call to ${url}`),
) {
  const calls: { url: string; headers: Headers }[] = [];
  mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, headers: new Headers(init.headers) });
    const { hostname, pathname } = new URL(url);
    if (!pathname.endsWith("/models")) return answer(url);
    const google = () =>
      Response.json({ models: [{ name: "models/gemma-9", supportedGenerationMethods: ["generateContent"] }] });
    const result =
      hostname === "generativelanguage.googleapis.com"
        ? (lists.google ?? google())
        : openAiList(hostname === "api.groq.com" ? (lists.groq ?? ["qwen/qwen-9"]) : (lists.openai ?? ["gpt-99"]));
    if (result instanceof Error) throw result;
    return result.clone();
  });
  return calls;
}
