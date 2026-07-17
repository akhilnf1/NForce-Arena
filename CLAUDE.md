# NForce Arena — Project Guide

Cricket Tournament Management Platform (modular monolith). Full product spec in
`docs/PRD.md`. The approved build plan lives in the plan file referenced by the
session; this guide captures the durable facts for working in the repo.

## Stack

- **Frontend:** React 18 + Vite + TanStack Query — `apps/web`
- **Backend:** Node 20 + Fastify 5 + TypeScript (ESM) — `apps/api`
- **ORM/DB:** Prisma 5 + PostgreSQL 16
- **Shared contracts:** Zod DTOs + enums — `packages/shared` (`@nforce/shared`)
- **Tooling:** npm workspaces, ESLint 9 (flat config), Vitest, Argon2 for hashing

## Layout

```
apps/api          Fastify backend
  prisma/         schema.prisma, seed.ts, MIGRATIONS.md, manual/critical_constraints.sql
  src/
    modules/      feature-first; each = routes + controller + service + repository + schema
    plugins/      prisma, auth (JWT + requireRole RBAC)
    adapters/     env-driven email + storage providers (adapter pattern)
    middleware/   errorHandler
    lib/          config (Zod-validated env), errors
    app.ts        builds Fastify instance; server.ts binds the port
apps/web          React + Vite (features/ mirror backend modules; lib/ = apiClient, queryClient)
packages/shared   src/dto (Zod), src/types/enums.ts
```

## Commands (run from repo root)

- `npm install` — install all workspaces
- `npm run db:up` / `db:down` — Postgres via docker-compose
- `npm run prisma:migrate` / `prisma:generate` / `seed` — DB lifecycle
- `npm run dev:api` (:4000) / `npm run dev:web` (:5173, proxies `/api` → api)
- `npm run typecheck` · `npm run lint` · `npm run test` — CI gate (all workspaces)

Env: copy `.env.example` → `.env`. `DATABASE_URL` and `JWT_SECRET` (≥16 chars) are
required; config is validated at boot in `apps/api/src/lib/config.ts` (fails fast).

## Architecture conventions

- **Clean architecture per module:** API (routes/controller) → Service (business
  rules) → Repository (Prisma). Cross-module calls go **service → service**, never
  into another module's repository.
- **DTOs:** define Zod schemas in `packages/shared`; backend validates with them,
  frontend imports the inferred types. One contract, no drift.
- **Adapters:** email + storage are selected by `EMAIL_PROVIDER` / `STORAGE_PROVIDER`
  env vars (console/resend/azure-acs, none/r2/b2/azure-blob) so the Azure migration
  is config, not a rewrite. Registered on the Fastify instance as `app.email` / `app.storage`.
- **Errors:** throw `AppError` subclasses (`lib/errors.ts`); the global handler in
  `middleware/errorHandler.ts` maps them + Zod + Postgres codes to a
  `{ error: { code, message, details } }` envelope.

## Critical DB constraints (Prisma CANNOT express these)

Prisma has no support for `EXCLUDE` constraints or partial (`WHERE`) unique indexes.
All three live in raw SQL — `apps/api/prisma/manual/critical_constraints.sql`, applied
via a hand-edited migration (see `prisma/MIGRATIONS.md`):

1. **No double-booked grounds** — GiST exclusion on overlapping `CONFIRMED` bookings
2. **No double-booked umpires** — GiST exclusion on overlapping `ACCEPTED` assignments
   (requires `startTime`/`endTime` denormalized onto `UmpireAssignment`, kept in sync
   in the service layer on any fixture reschedule)
3. **One active registration per player, per tournament** — partial unique index on
   `(tournamentId, playerId) WHERE status='ACTIVE'`

Postgres raises `23P01` (exclusion) / `23505` (unique); the error handler maps both to
**409 Conflict**. See `pgCode()` in `lib/errors.ts`.

## Gotchas

- ESM everywhere. Intra-package imports use explicit `.js` extensions (NodeNext).
- `prisma/seed.ts` is outside the build `src/` root — it has its own
  `prisma/tsconfig.json` and runs via `tsx`. Seed is idempotent (upserts 6 roles +
  a platform admin; override with `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`).
- Shared enums in `packages/shared/src/types/enums.ts` MUST stay in sync with the
  Prisma enums in `schema.prisma`.
- Docker is not required to develop, but IS required to run migrations/constraints
  locally — the constraint enforcement can only be verified against a live Postgres.

## Build order & status

Phases (PRD §6): Users&Auth → Tournaments → Registrations → Teams/Rosters → Grounds →
Bookings → Fixtures → Umpires → Results/Standings → Notifications. Each phase adds a
module under `apps/api/src/modules/` (registered in `app.ts` under `/api`) and its
DTOs in `packages/shared`.

- **Phase 0 — Scaffold: DONE.** Monorepo, full Prisma schema (15 PRD tables + enums,
  plus `AuthToken` and configurable standings-points fields on `Tournament`), infra
  plugins, adapters, health endpoints, seed, CI. Typecheck/lint/test all green.
- **Phase 1 — Users & Auth: DONE.** `modules/auth` (repository/service/controller/
  routes/mapper) + cross-cutting `modules/audit` (`writeAudit`, best-effort) and
  `modules/notifications` (`NotificationService.notify` — in-app row + optional email).
  Endpoints under `/api/auth`: `POST register|login|verify-email|resend-verification|
  request-password-reset|reset-password`, `GET/PATCH /me` (auth-guarded). Argon2
  passwords; one-time tokens are SHA-256 hashed at rest (`lib/crypto.ts`), single-use,
  TTL from `TOKEN_TTL_MINUTES`. Reset/resend are silent no-ops for unknown emails
  (no account enumeration). Web: `features/auth` (api client + `AuthProvider`/`useAuth`,
  token in localStorage). 8 service unit tests (in-memory fake repo, real Argon2).
- **Phase 2 — Tournaments: DONE.** `modules/tournaments` (repository/service/controller/
  routes/mapper) registered under `/api/tournaments`. Organizer CRUD + a guarded 7-status
  state machine (`transition(action)`; `DRAFT→PUBLISHED→REGISTRATION_OPEN→
  REGISTRATION_CLOSED→IN_PROGRESS→COMPLETED`, `CANCELLED` from any non-terminal; invalid
  transitions → 409). Owner-scoped writes (`assertCanManage`) with `PLATFORM_ADMIN`
  override; draft-only full edit + hard delete, post-publish limited to safe fields
  (description/location/points), delete → 409 (cancel instead). Public browse
  (`GET /`, `GET /:id`) excludes DRAFT; owner views at `GET /mine`, `GET /mine/:id`.
  Shared DTOs in `packages/shared/src/dto/tournament.dto.ts` (+ `PublicTournament` type).
  Web: `features/tournaments` (api + TanStack Query hooks, public list/detail, organizer
  dashboard + create/edit form + transition controls), routed via react-router in
  `App.tsx`/`main.tsx`. 9 service unit tests (in-memory fake repo).

- **Phase 3 — Registrations: NEXT.** One active registration per player per tournament
  (partial unique index already in `critical_constraints.sql`), registration windows,
  age eligibility as-of `startDate`.

### Auth conventions established in Phase 1 (reuse in later phases)

- **Module layering:** `X.repository.ts` (Prisma only) → `X.service.ts` (rules, takes
  a deps object incl. `prisma` for `writeAudit`) → `X.controller.ts` (builds the service
  from the Fastify instance, parses the shared Zod DTO with `.parse()`, shapes the
  response) → `X.routes.ts` (Fastify plugin, registered in `app.ts` under `/api`).
- **AuthN/AuthZ:** guard routes with `preHandler: app.authenticate`; role-gate with
  `app.requireRole('ORGANIZER', ...)`. Authenticated handlers read `req.authUser` (`sub`,
  `email`, `roles`).
- **Auditing:** call `writeAudit(prisma, {...})` on state changes. It never throws.
- **Never return the raw Prisma user** — map via `toPublicUser` (drops `passwordHash`).

## Ambiguities carried forward (assumptions, confirm before relevant phase)

- Results are team-level summaries (runs/wickets/overs + outcome), not ball-by-ball.
- Player stats = derived aggregates, no per-innings scorecards (MVP).
- Standings points configurable per tournament (default W=2/T=1/NR=1/L=0); NRR may be null.
- Age eligibility computed as-of tournament `startDate`.
- Users may hold multiple roles; RBAC checks "has role X".

## Progress & State Management
- You must always read `progress.md` at the beginning of a task.
- Update `progress.md` immediately after completing any individual step.
- Do not perform ad-hoc requests without logging them in `progress.md` first.
