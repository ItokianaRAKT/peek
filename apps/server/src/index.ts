import { existsSync } from "node:fs";
import { setDefaultAutoSelectFamilyAttemptTimeout } from "node:net";
import { join } from "node:path";
import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { createDb } from "./db/client.ts";
import { seed } from "./db/seed.ts";

const PORT = 4242;

// Node gives up on each address of a provider after 250 ms, too short for a slow connection.
setDefaultAutoSelectFamilyAttemptTimeout(5000);

// Not --env-file-if-exists: with a missing file, "node --watch" crashes on Ctrl+C and can leave the server running.
const envFile = join(import.meta.dirname, "../.env");
if (existsSync(envFile)) process.loadEnvFile(envFile);

const db = createDb(join(import.meta.dirname, "../data/peek.db"));
seed(db);

// Loopback only: traces hold private prompts and the server has no authentication.
const server = serve({ fetch: createApp(db).fetch, hostname: "127.0.0.1", port: PORT }, () => {
  console.log(`Peek server listening on http://localhost:${PORT}`);
});

server.on("error", (error: NodeJS.ErrnoException) => {
  console.error(
    error.code === "EADDRINUSE" ? `Port ${PORT} is already in use. Is another Peek server running?` : error,
  );
  process.exit(1);
});

// "once": a second Ctrl+C stops the process without waiting for running requests.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => server.close(() => db.$client.close()));
}
