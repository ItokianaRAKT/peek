# Peek

Peek records the calls your application makes to AI models and shows them in a local dashboard. It runs on your machine and stores everything in a SQLite file.

- **Traces**: the prompt, answer, latency, tokens, cost and error of each call, with search and filters.
- **Proxy**: an OpenAI-compatible URL that records the calls of any client, without changing its code.
- **Arena**: one prompt sent to two models, side by side, with a vote for the better answer. The models come from your providers' own lists.
- **Stats**: cost, latency, success rate and volume over 7 or 30 days.

On a wide screen, drag the line between two panels to resize them: the sidebar, the trace list, the two arena answers and the two middle stats panels. With the keyboard, focus the line and use the left and right arrows. The browser remembers the sizes, and a double-click restores the default.

![Traces view: a call streamed through the proxy, with its prompt, answer, latency, tokens and cost](docs/screenshots/traces.png)

<details>
<summary>Arena and Stats views</summary>

![Arena view: the same prompt answered by a Gemini model and a Groq model](docs/screenshots/arena.png)

![Stats view: cost, latency, success rate and requests per day](docs/screenshots/stats.png)

</details>

## Requirements

- Node.js 24. The server and the scripts run TypeScript directly. Tested with 24.18.
- pnpm 9. The repository pins 9.15.0.

## Quick start

From the repository root:

```sh
pnpm install
pnpm dev
```

Open <http://localhost:3000>. The dashboard runs on port 3000 and the server on port 4242. No configuration is needed: on first start, the server creates its database with an example project, "My AI App". Ctrl+C stops both.

To add 15 simulated traces, run this in a second terminal, then reload the dashboard:

```sh
pnpm --filter @peek/sdk example
```

The script calls no AI provider and needs no key. Each run adds 15 more traces.

Then record your own calls, in one of two ways:

- [`peek init`](#set-up-another-project-with-peek-init) adds the SDK to a JavaScript or TypeScript project.
- [The proxy](#record-any-openai-compatible-client-with-the-proxy) records any OpenAI-compatible client, in any language, by changing its base URL.

To start over with only the example project, stop the server and delete `apps/server/data/`.

### Production build

```sh
pnpm build
pnpm --filter @peek/server start   # first terminal
pnpm --filter web start            # second terminal
```

## Real answers in the arena

Without a provider key, the arena shows simulated answers, labelled as such. To call the real models:

1. Copy `apps/server/.env.example` to `apps/server/.env`, unless it already exists.
2. Fill in the keys you have.
3. Restart the server.

The two default models have a free tier, but each still needs a key: `gemini-3.8-flash` from [Google AI Studio](https://aistudio.google.com/apikey), and `openai/gpt-oss-120b` from [Groq](https://console.groq.com/keys). `gemini-3.5-flash-lite` and `gemini-4-hydrogen` have a free tier too: pick one of them when Peek says that Google is overloaded for `gemini-3.8-flash`.

The arena lists the models that each provider offers to your key, and a short built-in list for a provider without a key or that does not answer. The server keeps the lists for an hour: the refresh button above the answers asks the providers again. To use a model that is not listed, click **Custom ID** and type its exact id.

If a model shows "refused the API key" or "rejected the request (HTTP 400)", check its key first: Google answers 400 to an invalid key in the proxy. A model that its provider has retired shows "does not offer the model".

Google states that it uses free-tier content to improve its products. Do not send it confidential prompts.

## Record your own calls

`@peek/sdk` is a package of this workspace. It is not published on npm.

- From a package of this repository, add `"@peek/sdk": "workspace:*"` to its dependencies and run `pnpm install`.
- From another project on the same machine, use `peek init`, described below.

Build the SDK once before you use it: `pnpm --filter @peek/sdk build`.

### Set up another project with `peek init`

Install the `peek` command once, from the root of this repository:

```sh
pnpm install
pnpm --filter @peek/sdk build
pnpm -C packages/sdk link --global
```

If pnpm answers `Unable to find the global bin directory`, run `pnpm setup`, open a new terminal and run the last command again. `pnpm --filter @peek/sdk link --global` does not work: pnpm 9 rejects `--filter` with `link`.

Then, in the folder of your project that holds its `package.json`:

```sh
peek init
```

The command:

1. Adds `PEEK_API_URL=http://localhost:4242` to `.env` and `.env.example`, unless the variable is already there.
2. Creates `src/lib/peek.ts`, or `lib/peek.ts` when there is no `src` folder. It exports `peek` and `traceAI`, with the folder name as the project id. An existing file is kept.
3. Links `@peek/sdk` from this repository with pnpm, npm, Yarn or Bun. The nearest lockfile, in the folder or its parents, decides which one. Without a lockfile, it uses npm.

You can run it again safely: it only adds what is missing. The link points to this folder, so run `peek init` again if you move the repository.

```ts
import { traceAI } from "./lib/peek.ts";

const completion = await traceAI(
  { model: "openai/gpt-oss-120b", provider: "groq", userPrompt: prompt },
  () => callModel(prompt),
);
```

- To typecheck your project, set `allowImportingTsExtensions` (without emit) or `rewriteRelativeImportExtensions` in its `tsconfig.json`, because the SDK's types come from TypeScript source.
- Node.js does not load `.env` by itself. Without a framework that does, start your script with `node --env-file=.env`.
- Do not run `npx peek init` in a project that is not set up yet: npx ignores the pnpm global link and looks up `peek` on npm, which is an unrelated package. In a project where the SDK is already linked, `npx --no peek init` runs this one.

To remove the command, run `pnpm uninstall --global @peek/sdk`. To remove the SDK from a project, uninstall `@peek/sdk` with its package manager.

### Use the client

```ts
import { createPeekClient } from "@peek/sdk";

const peek = createPeekClient({ project: "my-project" });

// Stands for your real call: an OpenAI, Groq or Gemini client, or fetch.
async function callModel(prompt: string) {
  return {
    choices: [{ message: { content: `You said: ${prompt}` } }],
    usage: { prompt_tokens: 12, completion_tokens: 8 },
  };
}

const prompt = "Say hello";

// Measures the call, records its answer or its error, and returns its result unchanged.
const completion = await peek.withPeek(
  { model: "openai/gpt-oss-120b", provider: "groq", userPrompt: prompt, metadata: { feature: "greeting" } },
  () => callModel(prompt),
);
console.log(completion.choices[0].message.content);

// Records a call from data you already have.
peek.logTrace({
  model: "gemini-3.8-flash",
  provider: "google",
  userPrompt: prompt,
  response: "Hello!",
  latencyMs: 420,
  inputTokens: 12,
  outputTokens: 3,
});
```

Traces are sent in the background. If Peek is stopped or slow, your application carries on and the trace is lost. `withPeek` rethrows the original error of a failed call.

| Option | Default | Role |
| --- | --- | --- |
| `project` | required | Project id. The server creates the project when it is unknown |
| `endpoint` | `PEEK_API_URL`, then `http://localhost:4242` | Server URL |
| `enabled` | `true` | `false` runs your calls without recording them |
| `timeoutMs` | `3000` | Time after which sending a trace is given up |
| `debug` | `false` | Prints why a trace was not recorded, never its content |

`withPeek` reads the answer and tokens from OpenAI, Groq and Gemini results. For another format, pass `extract: (result) => ({ response, inputTokens, outputTokens })` next to `model`.

## Record any OpenAI-compatible client with the proxy

The server also answers `POST /v1/chat/completions` and `GET /v1/models` in OpenAI's format. It forwards each call to the real provider, returns the response unchanged, streamed or not, and records the trace. Point your client at it:

```sh
OPENAI_BASE_URL=http://localhost:4242/v1
```

To try it, with `GROQ_API_KEY` set in `apps/server/.env`:

```sh
curl http://localhost:4242/v1/chat/completions \
  -H "Content-Type: application/json" \
  -H "x-peek-project: my-project" \
  -d '{"model": "openai/gpt-oss-120b", "messages": [{"role": "user", "content": "Say hello"}]}'
```

| Header | Role |
| --- | --- |
| `Authorization: Bearer <key>` | Optional. Key of the provider that serves the model. Without it, Peek uses the one in `apps/server/.env` |
| `x-peek-project` | Optional. Project id of the trace, `proxy-default` when absent |
| `Content-Type: application/json` | Required |

The model name picks the provider:

| Model | Provider | Key in `apps/server/.env` |
| --- | --- | --- |
| `gemini-*` | Google | `GEMINI_API_KEY` |
| `llama-*`, `mixtral-*` | Groq | `GROQ_API_KEY` |
| `openai/gpt-oss-*`, when `PEEK_PROXY_TARGET_URL` is empty | Groq | `GROQ_API_KEY` |
| any other, when `PEEK_PROXY_TARGET_URL` is set | `PEEK_PROXY_TARGET_URL` | `OPENAI_API_KEY` |
| any other, when it is empty | The provider that lists the model, or OpenAI | That provider's key |

A key sent by the client always wins, and goes to the provider in this table. If your client insists on a key, a made-up one is refused by the provider: send a real one, or no `Authorization` header at all. In the same way, an OpenAI key sent with a `gemini-*` model goes to Google.

`PEEK_PROXY_TARGET_URL` takes the base URL of any OpenAI-compatible API, such as `https://openrouter.ai/api/v1`. It receives `OPENAI_API_KEY` when the client sends no key, so put that API's key there, or any value if it needs none.

`GET /v1/models` returns the same list as the arena. It is only a guide: the built-in list can hold models that your account cannot use, and any other model name works too.

### Vercel AI SDK

```ts
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { generateText } from "ai";

const peek = createOpenAICompatible({
  name: "peek",
  baseURL: "http://localhost:4242/v1",
  headers: { "x-peek-project": "my-project" },
  includeUsage: true, // exact token counts when streaming
});

const { text } = await generateText({ model: peek("gemini-3.8-flash"), prompt: "Say hello" });
```

With `@ai-sdk/openai`, `OPENAI_BASE_URL` is enough, but write `openai.chat("gpt-4o-mini")`: `openai("gpt-4o-mini")` calls `/v1/responses` and gets a 404. That package and the official `openai` one refuse to start without an `OPENAI_API_KEY`.

## Environment variables

| Variable | Where | Default | Role |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_PEEK_API_URL` | `apps/web/.env` | `http://localhost:4242` | Server called by the dashboard |
| `NEXT_PUBLIC_USE_MOCKS` | `apps/web/.env` | `false` | `true` shows built-in demo data, without a server |
| `GEMINI_API_KEY` | `apps/server/.env` | empty | Arena and proxy key for `gemini-*` and the other models Google lists |
| `GROQ_API_KEY` | `apps/server/.env` | empty | Arena and proxy key for `openai/gpt-oss-*`, `llama-*` and the other models Groq lists, and `mixtral-*` in the proxy |
| `OPENAI_API_KEY` | `apps/server/.env` | empty | Arena key for `gpt-*` and `o*` models, and proxy key for every model not sent to Google or Groq |
| `PEEK_PROXY_TARGET_URL` | `apps/server/.env` | `https://api.openai.com/v1` | API that gets the models the proxy does not send to Google or Groq |
| `PEEK_API_URL` | your application | `http://localhost:4242` | Server used by the SDK and the simulation script |

Each app has an `.env.example` to copy. Restart after a change. The `NEXT_PUBLIC_*` values are fixed at build time, so a production build must be rebuilt.

## Architecture

```
your application -- @peek/sdk --+
                                |
any OpenAI client -- /v1 -------+--> server (Hono, port 4242) --> SQLite
                                |        |
dashboard (Next.js, port 3000) -+        +--> Google, Groq, OpenAI or another API
```

| Path | Role |
| --- | --- |
| `apps/web` | Dashboard |
| `apps/server` | API, proxy, database and calls to the model providers |
| `packages/sdk` | Client that records calls from your application, and the `peek init` command |
| `packages/shared` | Zod schemas, types and model prices shared by the others |

The API endpoints and the development rules are in [AGENTS.md](AGENTS.md).

## Commands

| Command | Role |
| --- | --- |
| `pnpm dev` | Run the dashboard and the server |
| `pnpm build` | Build the dashboard and the SDK |
| `pnpm test` | Run the tests |
| `pnpm typecheck` | Check the types |
| `pnpm lint` | Lint the dashboard |
| `pnpm --filter @peek/sdk example` | Add 15 simulated traces to a running server |

## Known limits

- Costs are estimates from list prices, even when a free tier makes the call free. A model missing from `packages/shared/src/pricing.ts` costs $0, and the arena says so when you select it.
- With `withPeek`, a streamed call is recorded when the stream opens, without its answer or tokens. The proxy records the full answer.
- The proxy estimates tokens, at about four characters each, when the provider sends no count. This happens when streaming without `"stream_options": { "include_usage": true }`. The estimate leaves out images, tool definitions and thinking, so it can be far too low for a thinking model, and the trace says `tokensEstimated: true`.
- The proxy only handles chat completions: no `/v1/responses`, embeddings, images or audio. It keeps text and tool calls from an answer, and only the first choice when several are asked for.
- The proxy gives up on a provider that stays silent for 5 minutes.
- `process.exit()` loses the traces still being sent. A normal exit waits for them.
- The dashboard does not refresh by itself. Reload it to see new traces and projects.
- Open the dashboard at `http://localhost:3000`. The server refuses other origins, including `127.0.0.1:3000` or another port.
- There is no authentication, so the server only accepts connections from your machine. Traces hold your prompts in clear text in `apps/server/data/peek.db`.
