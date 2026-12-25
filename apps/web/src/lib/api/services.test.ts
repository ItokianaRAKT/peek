import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { FALLBACK_MODELS } from "@peek/shared";
import { getModels, refreshModels } from "./services.ts";

afterEach(() => mock.restoreAll());

test("loads the models, and refreshes them with the JSON content type the server requires", async () => {
  const fetchMock = mock.method(globalThis, "fetch", async () => Response.json(FALLBACK_MODELS));
  assert.deepEqual(await getModels(), FALLBACK_MODELS);
  assert.deepEqual(await refreshModels(), FALLBACK_MODELS);
  const [load, refresh] = fetchMock.mock.calls.map(({ arguments: [url, init] }) => ({
    path: new URL(String(url)).pathname,
    method: init?.method,
    type: new Headers(init?.headers).get("content-type"),
  }));
  assert.deepEqual(load, { path: "/api/models", method: "GET", type: null });
  assert.deepEqual(refresh, { path: "/api/models/refresh", method: "POST", type: "application/json" });
});
