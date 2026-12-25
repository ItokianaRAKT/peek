# Peek

Local observability and benchmarking platform for AI models. pnpm monorepo.

## Layout

| Path | Role |
| --- | --- |
| `apps/web` | Dashboard: Next.js App Router (`src/`), TypeScript strict, Tailwind CSS, Zustand, Zod |
| `apps/server` | `@peek/server`: local API and OpenAI-compatible proxy on port 4242, Hono, SQLite (`better-sqlite3`), Drizzle ORM |
| `packages/shared` | `@peek/shared`: Zod schemas, inferred types and model pricing, used by the web app and the server |
| `packages/sdk` | `@peek/sdk`: TypeScript client that records AI calls (`withPeek`, `logTrace`) and sends them to the server, and the `peek init` command |

## Commands

Run from the repository root: `pnpm install`, `pnpm dev`, `pnpm build`, `pnpm lint`, `pnpm typecheck`, `pnpm test`.

`pnpm dev` runs the dashboard (port 3000) and the server (port 4242) together. Ctrl+C stops both. Dashboard only: `pnpm --filter web dev`.

Server only: `pnpm --filter @peek/server dev` (or `start`, `test`, `db:generate`). It creates, migrates and seeds `apps/server/data/peek.db` at startup. Delete `apps/server/data/` to start over.

To add about 15 simulated traces to a running server: `pnpm --filter @peek/sdk example`. It calls no AI provider and exits with 1 if a trace is missing.

To install the `peek` command globally: `pnpm --filter @peek/sdk build`, then `pnpm -C packages/sdk link --global`. pnpm 9 rejects `--filter` with `link`.

For real arena answers, copy `apps/server/.env.example` to `apps/server/.env`, fill in the provider keys and restart the server. A model whose key is missing gets a simulated answer.

The dashboard calls the server by default, even without an `.env` file. To show built-in demo data without a server, copy `apps/web/.env.example` to `apps/web/.env` and set `NEXT_PUBLIC_USE_MOCKS=true`. `NEXT_PUBLIC_*` values are inlined at build time: restart or rebuild after changing them.

## Frontend rules

- Read `apps/web/AGENTS.md` before writing Next.js code: this version differs from older ones.
- Server Components by default. Add `'use client'` only to components that need interactivity, browser APIs or Zustand. Pages and layouts stay Server Components.
- Components never call `fetch`. They call the services in `src/lib/api/services.ts`, which call the server, or the mocks when `NEXT_PUBLIC_USE_MOCKS=true`.
- Mock data stays in `src/lib/mocks/`, loaded only by the dynamic import in `services.ts`. The mock arena answers for any model; `MODELS` in `data.ts` only holds the models of the demo traces.
- The arena gets its models from `getModels`. While they load or after a failure, it offers `FALLBACK_MODELS`: never hard-code a list in a component.
- Every view that loads data handles the `loading`, `error` and `empty` states.
- Files under `src/lib` import each other with relative paths and the `.ts` extension, so `node --test` can run them without a build.
- Icons are inline SVGs in `src/components/icons.tsx`. Do not install an icon package.
- Side-by-side panels are resized with `src/components/resize-handle.tsx`, placed just after the panel. Its size is a `--panel-*` CSS variable with a default in the class, saved in `localStorage` and restored by the script in `layout.tsx`.
- Dark theme only: background `#0B0D10`, 1px borders, emerald accent. Use the tokens in `globals.css`, not raw colors.

## Shared package rules

- Types come from the Zod schemas in `packages/shared/src/schemas/` through Zod inference. Import them from `@peek/shared`, never from a deep path, and do not redeclare them.
- The package has no build step: consumers run its TypeScript source, so use erasable syntax only and relative imports with the `.ts` extension.
- Model prices live only in `packages/shared/src/pricing.ts`. An unknown model costs 0 and has `pricingKnown: false`. `FALLBACK_MODELS` is built from the same table.

## SDK rules

- Nothing may reach the host application: no throw, no unhandled rejection, no awaited request. Anything that can fail runs inside `inBackground` in `src/index.ts`.
- Import from `@peek/shared` with `import type` only. The built JavaScript must have no runtime dependency.
- `pnpm --filter @peek/sdk build` compiles to `dist/`, which is what consumers import. Tests and typecheck run on the source, without a build.
- Result shapes and error codes live in `src/extract.ts`. Check field names in the provider's types, and never read a property of a stream: it can consume it.
- `@peek/shared` stays in `devDependencies`: Yarn 1 cannot link a package that has a `workspace:` dependency.
- `src/cli.ts` only reads the arguments; `peek init` lives in `src/init.ts`. It uses the Node standard library only, never overwrites a user's file or variable, and links the SDK last so a rerun finishes the job.
- Tests of `init` pass their own `run` function and never start a package manager. After changing `linkCommands`, try the real command in a temporary project.
- `examples/` is typechecked but never built. It imports `../src/index.ts`, so it runs without a build.
- With `debug: true`, print the reason only, never a prompt, an answer or an error thrown by `extract`.

## Server rules

- The server runs its TypeScript source with Node 24, without a build step: same syntax and import rules as the shared package.
- `createApp(db)` in `src/app.ts` holds the routes. Tests call `app.request` with `createDb(":memory:")`, never the network or `data/peek.db`.
- To change the database, edit `src/db/schema.ts`, run `pnpm --filter @peek/server db:generate`, and commit the generated files in `drizzle/`. They are applied at startup. Never edit a committed migration.
- Dates are stored as ISO 8601 UTC text with milliseconds (`toISOString()`), so they sort as text.
- Routes live in `src/routes/`. Read input with `parseBody` and `parseQuery` from `src/validation.ts`.
- To return an error, throw `ApiHttpError(status, code, message)`. Any other exception is logged and becomes a 500 `INTERNAL_ERROR`.
- Model providers live in `src/providers.ts`, called with plain `fetch`. A `ProviderError` message is shown to the user: never put a key or a provider's response body in it, and never log the original error.
- The proxy lives in `src/routes/proxy.ts`, and `src/chat-completions.ts` reads what it forwards. It never changes the request body, the response body or the status, and records one trace per forwarded request, after the response.
- A proxy trace or log never holds a key, a provider's error body or a raw `fetch` error. A failure to record never reaches the client.
- `findProvider` (arena) and `findProxyTarget` (proxy) in `src/providers.ts` pick the provider from the model's prefix, then from the model registry. `PEEK_PROXY_TARGET_URL`, when set, replaces the registry in the proxy.
- The model registry in `src/model-registry.ts` asks each provider that has a key for its models and keeps them in memory for 1 hour. A provider without a key or that fails gets its `FALLBACK_MODELS`, and a failure is retried after 1 minute. It never throws and never logs the original error.
- A simulated answer must say that it is simulated and name the missing variable.
- Tests that reach a provider stub `fetch` and set the three provider keys themselves. Proxy tests also set or clear `PEEK_PROXY_TARGET_URL`.
- Traces hold private prompts and there is no authentication. Keep the server on `127.0.0.1`, with the `Host` check, the single CORS origin and the JSON content type required on writes.

## API contracts

Base URL: `NEXT_PUBLIC_PEEK_API_URL` (default `http://localhost:4242`). Bodies are JSON and match the schemas in `packages/shared/src/schemas/`.

| Endpoint | Input | Response |
| --- | --- | --- |
| `GET /api/health` | | `{ "status": "ok" }` |
| `GET /api/projects` | | `Project[]`, oldest first |
| `POST /api/projects` | `CreateProject` | 201 `Project`, or 409 `CONFLICT` when the id is taken |
| `POST /api/ingest` | `IngestTracePayload` | 201 `Trace`; creates the project when it is unknown |
| `GET /api/traces` | query: `projectId`, optional `search`, `status`, `model` | `Trace[]`, newest first; `[]` for an unknown project |
| `GET /api/traces/:id` | | `Trace`, or 404 `NOT_FOUND` |
| `GET /api/models` | | `ModelInfo[]`, from the model registry |
| `POST /api/models/refresh` | `{}` | `ModelInfo[]`, asked again from the providers; 200 even when they fail |
| `POST /api/arena/compare` | `ArenaRunRequest` | `ArenaComparisonResult`; creates the project when it is unknown |
| `POST /api/arena/vote` | `ArenaVote` | `ArenaVote`, or 404 `NOT_FOUND` for an unknown run; voting again replaces the vote |
| `GET /api/stats` | query: `projectId`, `range` (`7d` or `30d`) | `StatsSummary` |
| `POST /v1/chat/completions` | OpenAI format; optional headers `Authorization: Bearer <key>` and `x-peek-project` (default `proxy-default`) | The provider's response, JSON or SSE, unchanged |
| `GET /v1/models` | | OpenAI list of the models in the model registry |

- Any non-2xx response under `/api` has an `ApiError` body: `{ "code": string, "message": string }`.
- Under `/v1`, Peek's own errors have OpenAI's shape, because its clients read it: `{ "error": { "message", "type", "param", "code" } }`. No key is a 401 and an unreachable provider a 502. Requests that Peek refuses are not recorded.
- An invalid body or query is a 400 `VALIDATION_ERROR` whose message names the fields. Empty query values count as absent.
- In an arena run, a failing model has `response: null` and a readable `error`, and the status stays 200. Arena runs are not recorded as traces.
- The browser calls the server cross-origin, so the server must send CORS headers for the dashboard origin (`http://localhost:3000` in development).
- Days are UTC calendar days. `StatsSummary.activity` always covers the last 7 days, whatever the range. Traces dated after today are left out of the stats.

## Git

- One feature = one `feat/...` branch created from `main`, merged with `--no-ff` once finished.
- Atomic commits: one file or one logical sub-task each.
- Messages in English, Conventional Commits format.
- No `Co-authored-by` trailer and no AI signature.
