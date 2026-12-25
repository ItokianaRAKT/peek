#!/usr/bin/env node
import { init, InitError } from "./init.ts";

const USAGE = `Usage: peek init

Sets up Peek in the current project: links @peek/sdk, adds PEEK_API_URL to .env
and .env.example, and creates src/lib/peek.ts (or lib/peek.ts without src/).`;

const args = process.argv.slice(2);
if (args.length === 1 && args[0] === "init") {
  try {
    init(process.cwd());
  } catch (error) {
    if (!(error instanceof InitError)) throw error;
    console.error(error.message);
    process.exitCode = 1;
  }
} else if (args.length === 0 || args[0] === "--help" || args[0] === "-h") {
  console.log(USAGE);
} else {
  console.error(`Unknown command: ${args.join(" ")}\n\n${USAGE}`);
  process.exitCode = 1;
}
