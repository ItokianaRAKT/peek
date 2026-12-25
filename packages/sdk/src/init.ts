import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

const SDK_DIR = dirname(import.meta.dirname);
const ENV_LINE = "PEEK_API_URL=http://localhost:4242";

const LOCKFILES = [
  ["pnpm-lock.yaml", "pnpm"],
  ["package-lock.json", "npm"],
  ["yarn.lock", "yarn"],
  ["bun.lock", "bun"],
  ["bun.lockb", "bun"],
] as const;

export type Command = { program: string; args: string[]; cwd: string };

/** Runs a command and throws when it fails. */
export type RunCommand = (command: Command) => void;

/** An error whose message is meant for the user. */
export class InitError extends Error {}

// shortcut: no shell, so npm, pnpm and yarn do not start on Windows (.cmd files). Revisit if Windows is supported.
const runCommand: RunCommand = ({ program, args, cwd }) => {
  const { error, status } = spawnSync(program, args, { cwd, stdio: "inherit" });
  if (error) throw "code" in error && error.code === "ENOENT" ? new Error(`${program} is not installed`) : error;
  if (status !== 0) throw new Error(`exit code ${status}`);
};

/** The nearest lockfile wins: in a monorepo, it is in a parent directory. */
function findLockfile(dir: string): { dir: string; manager: (typeof LOCKFILES)[number][1] } | undefined {
  for (const [file, manager] of LOCKFILES) {
    if (existsSync(join(dir, file))) return { dir, manager };
  }
  const parent = dirname(dir);
  return parent === dir ? undefined : findLockfile(parent);
}

export function linkCommands(cwd: string): Command[] {
  const lock = findLockfile(cwd);
  const program = lock?.manager ?? "npm";
  const spec = `@peek/sdk@link:${SDK_DIR}`;
  switch (program) {
    case "npm":
      return [{ program, args: ["install", SDK_DIR], cwd }];
    case "pnpm":
      // Without -w, pnpm refuses to add a dependency to a workspace root.
      return [{ program, args: ["add", ...(existsSync(join(cwd, "pnpm-workspace.yaml")) ? ["-w"] : []), spec], cwd }];
    case "yarn":
      // Yarn 1 needs -W at a workspace root and ignores it elsewhere. Later versions reject it.
      return [{ program, args: ["add", ...(isYarnBerry(lock!.dir) ? [] : ["-W"]), spec], cwd }];
    case "bun":
      // Not `spec`: Bun 1.3.0 and older refuse a path after `link:`.
      return [
        { program, args: ["link"], cwd: SDK_DIR },
        { program, args: ["link", "@peek/sdk", "--save"], cwd },
      ];
  }
}

function isYarnBerry(dir: string) {
  return existsSync(join(dir, ".yarnrc.yml")) || /^__metadata:/m.test(readFileSync(join(dir, "yarn.lock"), "utf8"));
}

function addEnvLine(path: string) {
  const content = existsSync(path) ? readFileSync(path, "utf8") : "";
  if (/^\s*(?:export\s+)?PEEK_API_URL\s*=/m.test(content)) return false;
  appendFileSync(path, `${content && !content.endsWith("\n") ? "\n" : ""}${ENV_LINE}\n`);
  return true;
}

function clientSource(project: string) {
  return `import { createPeekClient } from "@peek/sdk";

export const peek = createPeekClient({ project: ${JSON.stringify(project)} });

export const traceAI = peek.withPeek;
`;
}

/** Sets up Peek in the project at `cwd`. Running it again only adds what is missing. */
export function init(cwd: string, run: RunCommand = runCommand, log: (line: string) => void = console.log) {
  if (!existsSync(join(cwd, "package.json"))) {
    throw new InitError(`No package.json in ${cwd}. Run "peek init" at the root of your project.`);
  }

  for (const file of [".env", ".env.example"]) {
    log(addEnvLine(join(cwd, file)) ? `${file}: added PEEK_API_URL` : `${file}: PEEK_API_URL already set, kept`);
  }

  const client = existsSync(join(cwd, "src")) ? "src/lib/peek.ts" : "lib/peek.ts";
  if (existsSync(join(cwd, client))) {
    log(`${client}: already exists, kept`);
  } else {
    mkdirSync(dirname(join(cwd, client)), { recursive: true });
    writeFileSync(join(cwd, client), clientSource(basename(cwd)));
    log(`${client}: created`);
  }

  // Last, because it is the step most likely to fail: the rest is then already done.
  for (const command of linkCommands(cwd)) {
    const text = [command.program, ...command.args.map((arg) => (/\s/.test(arg) ? JSON.stringify(arg) : arg))].join(" ");
    log(`Running ${text}`);
    try {
      run(command);
    } catch (error) {
      throw new InitError(
        `Could not link @peek/sdk: ${(error as Error).message}\nFix the problem, then run "peek init" again, or run this in ${command.cwd}:\n  ${text}`,
      );
    }
  }
  log(`Done. Import traceAI from ${client} to record your AI calls.`);
}
