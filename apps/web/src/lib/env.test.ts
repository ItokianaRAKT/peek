import assert from "node:assert/strict";
import { test } from "node:test";

test("calls the local server when nothing is configured", async () => {
  delete process.env.NEXT_PUBLIC_PEEK_API_URL;
  delete process.env.NEXT_PUBLIC_USE_MOCKS;
  const { env } = await import("./env.ts");
  assert.deepEqual(env, { NEXT_PUBLIC_PEEK_API_URL: "http://localhost:4242", NEXT_PUBLIC_USE_MOCKS: false });
});
