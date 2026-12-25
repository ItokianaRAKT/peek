import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { z } from "zod";
import { fetchApi } from "./client.ts";

const schema = z.object({ id: z.number() });

function stubFetch(body: string, status = 200) {
  return mock.method(globalThis, "fetch", async () => new Response(body, { status }));
}

afterEach(() => mock.restoreAll());

test("returns the validated body and skips empty query values", async () => {
  const fetchMock = stubFetch('{"id":1}');
  assert.deepEqual(await fetchApi("/api/x", schema, { query: { a: "1 2", b: undefined, c: "" } }), { id: 1 });
  assert.equal(String(fetchMock.mock.calls[0].arguments[0]), "http://localhost:4242/api/x?a=1+2");
});

test("rejects a body that does not match the schema", async () => {
  mock.method(console, "error", () => {});
  stubFetch('{"id":"1"}');
  await assert.rejects(fetchApi("/api/x", schema), { code: "invalid_response" });
});

test("surfaces the server's ApiError, or the status when the body is not one", async () => {
  stubFetch('{"code":"not_found","message":"Nope"}', 404);
  await assert.rejects(fetchApi("/api/x", schema), { code: "not_found", message: "Nope" });
  mock.restoreAll();
  stubFetch("<html>", 502);
  await assert.rejects(fetchApi("/api/x", schema), { code: "http_error" });
});

test("tells timeouts, network failures and caller aborts apart", async () => {
  mock.method(globalThis, "fetch", (_url: unknown, init: RequestInit) =>
    new Promise((_, reject) => {
      const keepAlive = setTimeout(() => {}, 1000);
      init.signal?.addEventListener("abort", () => {
        clearTimeout(keepAlive);
        reject(init.signal?.reason);
      });
    }),
  );
  await assert.rejects(fetchApi("/api/x", schema, { timeoutMs: 5 }), { code: "timeout" });
  const controller = new AbortController();
  const pending = fetchApi("/api/x", schema, { signal: controller.signal });
  controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
  mock.restoreAll();
  mock.method(globalThis, "fetch", async () => Promise.reject(new TypeError("fetch failed")));
  await assert.rejects(fetchApi("/api/x", schema), { code: "network_error" });
});
