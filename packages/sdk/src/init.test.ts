import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test, type TestContext } from "node:test";
import { init, linkCommands, type Command } from "./init.ts";

const SDK_DIR = dirname(import.meta.dirname);
const SPEC = `@peek/sdk@link:${SDK_DIR}`;
const ENV_LINE = "PEEK_API_URL=http://localhost:4242\n";

/** Creates a project folder holding the given files. */
function createProject(t: TestContext, files: Record<string, string> = {}, name = "my-app") {
  const root = mkdtempSync(join(tmpdir(), "peek-init-"));
  t.after(() => rmSync(root, { recursive: true }));
  const cwd = join(root, name);
  mkdirSync(cwd);
  for (const [path, content] of Object.entries({ "package.json": "{}", ...files })) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), content);
  }
  return cwd;
}

/** Runs init without a package manager. */
function runInit(cwd: string, onCommand: (command: Command) => void = () => {}) {
  const commands: Command[] = [];
  const lines: string[] = [];
  const run = (command: Command) => {
    commands.push(command);
    onCommand(command);
  };
  init(cwd, run, (line) => lines.push(line));
  return { commands, output: lines.join("\n") };
}

const read = (cwd: string, path: string) => readFileSync(join(cwd, path), "utf8");

const MANAGERS: [name: string, files: Record<string, string>, program: string, args: string[]][] = [
  ["no lockfile", {}, "npm", ["install", SDK_DIR]],
  ["npm", { "package-lock.json": "" }, "npm", ["install", SDK_DIR]],
  ["pnpm", { "pnpm-lock.yaml": "" }, "pnpm", ["add", SPEC]],
  ["pnpm workspace root", { "pnpm-lock.yaml": "", "pnpm-workspace.yaml": "" }, "pnpm", ["add", "-w", SPEC]],
  ["Yarn 1", { "yarn.lock": "# yarn lockfile v1\n" }, "yarn", ["add", "-W", SPEC]],
  ["Yarn 2+, from its lockfile", { "yarn.lock": "# Generated\n\n__metadata:\n  version: 8\n" }, "yarn", ["add", SPEC]],
  ["Yarn 2+, from its settings", { "yarn.lock": "", ".yarnrc.yml": "" }, "yarn", ["add", SPEC]],
];

for (const [name, files, program, args] of MANAGERS) {
  test(`links the SDK with the right command: ${name}`, (t) => {
    const cwd = createProject(t, files);
    assert.deepEqual(linkCommands(cwd), [{ program, args, cwd }]);
  });
}

for (const lockfile of ["bun.lock", "bun.lockb"]) {
  test(`registers the SDK, then links it: ${lockfile}`, (t) => {
    const cwd = createProject(t, { [lockfile]: "" });
    assert.deepEqual(linkCommands(cwd), [
      { program: "bun", args: ["link"], cwd: SDK_DIR },
      { program: "bun", args: ["link", "@peek/sdk", "--save"], cwd },
    ]);
  });
}

test("the nearest lockfile wins over those of parent folders", (t) => {
  const root = createProject(t, {
    "pnpm-lock.yaml": "",
    "pnpm-workspace.yaml": "",
    "apps/web/package.json": "{}",
    "apps/old/yarn.lock": "",
  });
  assert.deepEqual(linkCommands(join(root, "apps/web"))[0], { program: "pnpm", args: ["add", SPEC], cwd: join(root, "apps/web") });
  assert.equal(linkCommands(join(root, "apps/old"))[0].program, "yarn");
});

test("creates the env files and lib/peek.ts", (t) => {
  const cwd = createProject(t);
  const { commands } = runInit(cwd);
  assert.equal(read(cwd, ".env"), ENV_LINE);
  assert.equal(read(cwd, ".env.example"), ENV_LINE);
  assert.equal(
    read(cwd, "lib/peek.ts"),
    `import { createPeekClient } from "@peek/sdk";

export const peek = createPeekClient({ project: "my-app" });

export const traceAI = peek.withPeek;
`,
  );
  assert.equal(commands.length, 1);
});

test("uses src/lib when src exists", (t) => {
  const cwd = createProject(t, { "src/index.ts": "" });
  runInit(cwd);
  assert.ok(existsSync(join(cwd, "src/lib/peek.ts")));
  assert.ok(!existsSync(join(cwd, "lib")));
});

test("keeps the content of env files", (t) => {
  const cwd = createProject(t, { ".env": "SECRET=1", ".env.example": "# PEEK_API_URL=old\n" });
  runInit(cwd);
  assert.equal(read(cwd, ".env"), `SECRET=1\n${ENV_LINE}`);
  assert.equal(read(cwd, ".env.example"), `# PEEK_API_URL=old\n${ENV_LINE}`);
});

test("keeps a PEEK_API_URL that is already set", (t) => {
  const files = { ".env": "A=1\nPEEK_API_URL=http://localhost:9999", ".env.example": "export PEEK_API_URL=\n" };
  const cwd = createProject(t, files);
  runInit(cwd);
  assert.equal(read(cwd, ".env"), files[".env"]);
  assert.equal(read(cwd, ".env.example"), files[".env.example"]);
});

test("keeps an existing peek.ts and says so", (t) => {
  const cwd = createProject(t, { "lib/peek.ts": "// mine" });
  assert.match(runInit(cwd).output, /lib\/peek\.ts: already exists, kept/);
  assert.equal(read(cwd, "lib/peek.ts"), "// mine");
});

test("escapes the folder name", (t) => {
  const name = 'it\'s "my" ${app}';
  const cwd = createProject(t, {}, name);
  runInit(cwd);
  assert.ok(read(cwd, "lib/peek.ts").includes(`project: ${JSON.stringify(name)} }`));
});

test("changes nothing without a package.json", (t) => {
  const cwd = createProject(t);
  rmSync(join(cwd, "package.json"));
  assert.throws(() => runInit(cwd, () => assert.fail("a command ran")), /No package\.json/);
  assert.deepEqual(readdirSync(cwd), []);
});

test("a failed link gives the command to retry, and a second run changes no file", (t) => {
  const cwd = createProject(t, { "pnpm-lock.yaml": "" });
  assert.throws(
    () => runInit(cwd, () => { throw new Error("exit code 1"); }),
    (error: Error) => error.message.includes("exit code 1") && error.message.includes("pnpm add") && error.message.includes(SPEC),
  );
  const files = [".env", ".env.example", "lib/peek.ts"];
  const before = files.map((file) => read(cwd, file));
  assert.equal(runInit(cwd).commands.length, 1);
  assert.deepEqual(files.map((file) => read(cwd, file)), before);
});

test("the CLI exits with 1 on an unknown command or a missing package.json", (t) => {
  const cwd = createProject(t);
  rmSync(join(cwd, "package.json"));
  const cli = (...args: string[]) =>
    spawnSync(process.execPath, [join(import.meta.dirname, "cli.ts"), ...args], { cwd, encoding: "utf8" });
  assert.equal(cli().status, 0);
  assert.match(cli("nope").stderr, /Unknown command: nope[^]*Usage: peek init/);
  assert.equal(cli("nope").status, 1);
  assert.match(cli("init").stderr, /^No package\.json/);
  assert.equal(cli("init").status, 1);
});
