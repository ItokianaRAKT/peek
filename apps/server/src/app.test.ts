import assert from "node:assert/strict";
import { test } from "node:test";
import { createApp } from "./app.ts";
import { createDb } from "./db/client.ts";

const app = createApp(createDb(":memory:"));
app.get("/api/crash", () => {
  throw new Error("secret detail");
});

const ORIGIN = "http://localhost:3000";
const allowedOrigin = (response: Response) => response.headers.get("access-control-allow-origin");

async function assertError(response: Response, status: number, code: string) {
  assert.equal(response.status, status);
  const body = await response.json();
  assert.deepEqual(Object.keys(body), ["code", "message"]);
  assert.equal(body.code, code);
  return body;
}

test("health answers ok", async () => {
  const response = await app.request("/api/health");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "ok" });
});

test("only the dashboard origin gets CORS headers", async () => {
  for (const method of ["GET", "OPTIONS"]) {
    const send = (origin: string) => app.request("/api/health", { method, headers: { origin } });
    assert.equal(allowedOrigin(await send(ORIGIN)), ORIGIN);
    assert.equal(allowedOrigin(await send("https://evil.example")), null);
  }
});

test("errors are { code, message }, readable by the dashboard, and hide internals", async (t) => {
  await assertError(await app.request("/api/nope"), 404, "NOT_FOUND");

  const log = t.mock.method(console, "error", () => {});
  const crash = await app.request("/api/crash", { headers: { origin: ORIGIN } });
  assert.equal(allowedOrigin(crash), ORIGIN);
  const { message } = await assertError(crash, 500, "INTERNAL_ERROR");
  assert.ok(!message.includes("secret"));
  assert.equal(log.mock.callCount(), 1);
});

test("writes need a JSON content type", async () => {
  const post = (headers: HeadersInit) => app.request("/api/nope", { method: "POST", headers, body: "{}" });
  await assertError(await post({ "content-type": "text/plain" }), 415, "UNSUPPORTED_MEDIA_TYPE");
  await assertError(await post({ "content-type": "text/plain; application/json" }), 415, "UNSUPPORTED_MEDIA_TYPE");
  await assertError(await app.request("/api/nope", { method: "DELETE" }), 415, "UNSUPPORTED_MEDIA_TYPE");
  await assertError(await post({ "content-type": "application/json; charset=utf-8" }), 404, "NOT_FOUND");
});

test("only local hosts are served", async () => {
  await assertError(await app.request("http://evil.example:4242/api/health"), 403, "FORBIDDEN");
  assert.equal((await app.request("http://127.0.0.1:4242/api/health")).status, 200);
});
