# Peek

Local observability and benchmarking platform for AI models. pnpm monorepo.

## Layout

| Path | Role |
| --- | --- |
| `apps/web` | Dashboard: Next.js App Router (`src/`), TypeScript strict, Tailwind CSS, Zustand, Zod |
| `apps/server` | Reserved for the backend (port 4242) |
| `packages/shared` | `@peek/shared`: Zod schemas, inferred types and model pricing, used by the web app and the server |
| `packages/sdk` | Reserved for the TypeScript SDK |

## Commands

Run from the repository root: `pnpm install`, `pnpm dev`, `pnpm build`, `pnpm lint`, `pnpm typecheck`, `pnpm test`.

To use a real backend, copy `apps/web/.env.example` to `apps/web/.env.local` and set `NEXT_PUBLIC_USE_MOCKS=false`. `NEXT_PUBLIC_*` values are inlined at build time: restart or rebuild after changing them.

## Frontend rules

- Read `apps/web/AGENTS.md` before writing Next.js code: this version differs from older ones.
- Server Components by default. Add `'use client'` only to components that need interactivity, browser APIs or Zustand. Pages and layouts stay Server Components.
- Components never call `fetch`. They call the services in `src/lib/api/services.ts`, which pick mocks or REST from `NEXT_PUBLIC_USE_MOCKS`.
- Every view that loads data handles the `loading`, `error` and `empty` states.
- Files under `src/lib` import each other with relative paths and the `.ts` extension, so `node --test` can run them without a build.
- Icons are inline SVGs in `src/components/icons.tsx`. Do not install an icon package.
- Dark theme only: background `#0B0D10`, 1px borders, emerald accent. Use the tokens in `globals.css`, not raw colors.

## Shared package rules

- Types come from the Zod schemas in `packages/shared/src/schemas/` through Zod inference. Import them from `@peek/shared`, never from a deep path, and do not redeclare them.
- The package has no build step: consumers run its TypeScript source, so use erasable syntax only and relative imports with the `.ts` extension.
- Model prices live only in `packages/shared/src/pricing.ts`. An unknown model costs 0.

## API contracts

Base URL: `NEXT_PUBLIC_PEEK_API_URL` (default `http://localhost:4242`). Bodies are JSON and match the schemas in `packages/shared/src/schemas/`.

| Endpoint | Input | Response |
| --- | --- | --- |
| `GET /api/health` | | `{ "status": "ok" }` |
| `GET /api/projects` | | `Project[]` |
| `GET /api/traces` | query: `projectId`, optional `search`, `status`, `model` | `Trace[]`, newest first |
| `GET /api/traces/:id` | | `Trace` |
| `POST /api/arena/compare` | `ArenaRunRequest` | `ArenaComparisonResult` |
| `POST /api/arena/vote` | `ArenaVote` | `ArenaVote` |
| `GET /api/stats` | query: `projectId`, `range` (`7d` or `30d`) | `StatsSummary` |

- Any non-2xx response has an `ApiError` body: `{ "code": string, "message": string }`.
- The browser calls the server cross-origin, so the server must send CORS headers for the dashboard origin (`http://localhost:3000` in development).
- Days are UTC calendar days. `StatsSummary.activity` always covers the last 7 days, whatever the range.

## Git

- One feature = one `feat/...` branch created from `main`, merged with `--no-ff` once finished.
- Atomic commits: one file or one logical sub-task each.
- Messages in English, Conventional Commits format.
- No `Co-authored-by` trailer and no AI signature.
