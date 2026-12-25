import assert from "node:assert/strict";
import { test } from "node:test";
import { Hono } from "hono";
import { z } from "zod";
import { parseBody, parseQuery } from "./validation.ts";

const schema = z.object({ name: z.string(), nested: z.object({ size: z.number() }).optional() });
const app = new Hono();
app.post("/", async (c) => c.json(await parseBody(c, schema)));
app.get("/", (c) => c.json(parseQuery(c, schema)));
app.onError((error, c) => c.text(error.message, 400));

test("names every invalid field in one line", async () => {
  const send = async (body: string) => (await app.request("/", { method: "POST", body })).text();
  assert.match(await send('{"nested":{"size":"big"}}'), /^name: .+; nested\.size: .+$/);
  assert.match(await send("[]"), /expected object/);
  for (const body of ["{oops", ""]) assert.equal(await send(body), "The request body is not valid JSON.");
});

test("an empty query value counts as absent", async () => {
  assert.deepEqual(await (await app.request("/?name=a&nested=")).json(), { name: "a" });
  assert.match(await (await app.request("/?name=")).text(), /^name: /);
});
