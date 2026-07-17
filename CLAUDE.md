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

- **Phase 3 — Registrations: DONE.** `modules/registrations` (repository/service/
  controller/routes/mapper) under `/api/registrations`. Player self-registration with an
  **eligibility gate** (tournament must be `REGISTRATION_OPEN`; within registration
  window; age as-of `startDate` vs `minAge`/`maxAge`) and a service-level duplicate guard
  (no second PENDING/ACTIVE); the partial unique index (`WHERE status='ACTIVE'`) is the
  DB backstop → 409. Approval flow: `PENDING → ACTIVE` (approve) / `REJECTED` (reject) by
  the tournament owner or `PLATFORM_ADMIN`; player (or admin) withdraws PENDING/ACTIVE →
  `WITHDRAWN`. Endpoints: `POST /`, `GET /mine`, `POST /:id/withdraw` (player/authed);
  `GET /tournament/:tournamentId`, `POST /:id/approve|reject` (organizer). Notifies player
  (submit/approve/reject) + organizer (pending). **Cross-module rule honored**: the
  service depends on `TournamentService` (added `getById`, no DRAFT filter) and
  `AuthService` (`me` for DOB) — never their repositories. Shared DTOs in
  `dto/registration.dto.ts` (`createRegistrationSchema` — note: `registerSchema` was
  already taken by auth) + `PublicRegistration` type (embeds minimal player identity).
  Web: `features/registrations` (register button + organizer review panel on the
  tournament page, `My registrations` page with withdraw). 12 service unit tests.

- **Phase 4 — Teams & Rosters: DONE.** `modules/teams` (repository/service/controller/
  routes/mapper) under `/api/teams`. `TEAM_MANAGER`/`PLATFORM_ADMIN` team CRUD
  (owner-scoped `assertCanManage`; detail also visible to a roster member); optional
  `Team.tournamentId` link validated via `TournamentService.getById`. **Roster invitation
  machine**: invite → `INVITED` (re-inviting a `DECLINED`/`REMOVED` player reuses the row;
  already `INVITED`/`ACTIVE` → 409, `@@unique([teamId, playerId])` is the DB backstop);
  player accept → `ACTIVE` (+`joinedAt`) / decline → `DECLINED`; manager remove →
  `REMOVED`. Wrong-actor → 403, wrong-status → 409. Endpoints: `POST /`, `GET /mine`,
  `GET/PATCH/DELETE /:id`, `POST /:id/roster`, `POST /:id/roster/:rosterId/remove`, and
  player-centric `GET /roster/mine`, `POST /roster/:rosterId/accept|decline` (static
  routes declared before `/:id`). Invited player validated via `AuthService.me`; notifies
  player + manager. Shared DTOs in `dto/team.dto.ts` (+ `PublicTeam`/`PublicRosterEntry`
  types). Web: `features/teams` (My teams + create, Team detail w/ roster + invite,
  My invitations). 16 service unit tests.

- **Phase 5 — Grounds: DONE.** `modules/grounds` (repository/service/controller/routes/
  mapper) under `/api/grounds`. `GROUND_OWNER`/`PLATFORM_ADMIN` ground CRUD (owner-scoped
  `assertCanManage`); grounds default to `ACTIVE`, owner toggles `INACTIVE` via update.
  Public browse (`GET /`, `GET /:id`) shows only `ACTIVE` grounds; owner views at
  `GET /mine`, `GET /mine/:id` (all statuses, static routes before `/:id`). Cross-module
  `getById` (no status filter) added for Phase 6 bookings. Delete is a hard delete (a
  ground with bookings → Postgres FK violation → 409 via the error handler). No cross-
  module service deps (owner is the actor). Shared DTOs in `dto/ground.dto.ts` +
  `PublicGround`/`PaginatedGrounds` types. Web: `features/grounds` (public `GroundList`,
  `MyGrounds` owner dashboard w/ register + activate/deactivate + delete). 10 service unit
  tests.

- **Phase 6 — Bookings: DONE.** `modules/bookings` (repository/service/controller/routes/
  mapper) under `/api/bookings`. Organizers request a ground time slot → `REQUESTED`
  (INACTIVE ground → 409; optional `tournamentId` link validated for ownership); ground
  owner/`PLATFORM_ADMIN` `confirm` → `CONFIRMED` / `reject` → `REJECTED`; requester/admin
  `cancel` a REQUESTED/CONFIRMED → `CANCELLED`. Wrong-actor → 403, wrong-status → 409. On
  confirm, a service-level overlap guard (`findOverlappingConfirmed`, half-open `[start,end)`
  range) rejects a clash with an existing `CONFIRMED` booking; the GiST exclusion constraint
  `no_double_booked_ground` (critical constraint #1, raw SQL) is the DB backstop → 409
  (Postgres `23P01`). Endpoints: `POST /`, `GET /mine`, `POST /:id/cancel` (organizer/authed);
  `GET /incoming` (owner queue, admin sees all), `POST /:id/confirm|reject` (owner); shared
  `GET /:id` (requester/owner/admin) — static `/mine`, `/incoming` before `/:id`. Notifies
  ground owner (request/cancel) + requester (confirm/reject). **Cross-module rule honored** —
  depends on `GroundService.getById` (no status filter) + `TournamentService.getById`, never
  their repositories. Shared DTOs in `dto/booking.dto.ts` (+ `PublicBooking` type). Web:
  `features/bookings` (`MyBookings` organizer request/cancel, `IncomingBookings` owner
  confirm/reject). 14 service unit tests.

- **Phase 7 — Fixtures: DONE.** `modules/fixtures` (repository/service/controller/routes/
  mapper) under `/api/fixtures`. `ORGANIZER` (owner of the tournament) or `PLATFORM_ADMIN`
  schedules matches within their tournament (`assertOwnsTournament`); home/away teams are
  validated to belong to the same tournament (`Team.tournamentId` match) and must differ.
  **Guarded 4-status machine** via `transition(action)`: `SCHEDULED↔POSTPONED`,
  `SCHEDULED→COMPLETED`, `→CANCELLED` from either live status; invalid transitions → 409.
  A fixture may sit on a `CONFIRMED` `GroundBooking` (`GroundBooking.fixtureId` unique link):
  the booking supplies the fixture's ground, and its reserved window **mirrors** the fixture
  schedule — attach on schedule, `syncFixtureWindow` on reschedule, `detachFixture` on
  cancel/delete. Attaching/syncing re-runs the overlap guard (`findOverlappingConfirmed`);
  the `no_double_booked_ground` GiST exclusion is the DB backstop → 409. Endpoints:
  `POST /`, `GET /mine`, `PATCH /:id`, `POST /:id/transition`, `DELETE /:id` (organizer);
  public `GET /tournament/:tournamentId` (browse, 404 if the tournament isn't public) and
  `GET /:id`. Static `/mine`, `/tournament/:tournamentId` before `/:id`. Notifies both
  teams' managers on schedule/reschedule/transition. **Cross-module rule honored** — depends
  on `TournamentService` (`getById`/`getPublic`), `TeamService.getInternal` (new, no-actor
  getter), `GroundService.getById`, and `BookingService` (new `attachToFixture`/
  `syncFixtureWindow`/`detachFixture`), never their repositories. Shared DTOs in
  `dto/fixture.dto.ts` (+ `PublicFixture` type). Web: `features/fixtures`
  (`TournamentFixtures` panel on the tournament page — public schedule list + organizer
  schedule form and per-fixture controls; `MyFixtures` organizer overview). 15 service
  unit tests.

- **Phase 8 — Umpires: DONE.** `modules/umpires` (repository/service/controller/routes/
  mapper) under `/api/umpires`. Two ways to fill a fixture's role slot: a `UMPIRE` **applies**
  (`POST /apply` → `APPLIED`) or the fixture's organizer **assigns** one directly
  (`POST /assign` → `ACCEPTED`). Organizer (owner of the fixture's tournament) or
  `PLATFORM_ADMIN` `accept`s (`APPLIED→ACCEPTED`) / `decline`s (`APPLIED→DECLINED`); the umpire
  (or admin) `withdraw`s their `APPLIED`/`ACCEPTED` slot → `WITHDRAWN`. Wrong-actor → 403,
  wrong-status → 409. `startTime`/`endTime` are **denormalized from the fixture** on create.
  **Second critical constraint in play** — accept/assign run a service overlap guard
  (`findOverlappingAccepted`, half-open `[start,end)`), with the `no_double_booked_umpire` GiST
  exclusion (raw SQL, `WHERE status='ACCEPTED'`) as the DB backstop → 409 (`23P01`). The
  `@@unique([fixtureId, role])` index backs the one-umpire-per-role-slot rule (a filled slot →
  409; a `DECLINED`/`WITHDRAWN` row is reused). Endpoints: `POST /apply`, `GET /mine`,
  `POST /:id/withdraw` (umpire/authed); `POST /assign`, `GET /fixture/:fixtureId`,
  `POST /:id/accept|decline` (organizer); shared `GET /:id`. Static routes before `/:id`.
  Notifies organizer (apply/withdraw) + umpire (assign/accept/decline). **Cross-module rule
  honored** — depends on `FixtureService` (`getPublic`), `TournamentService` (`getById`),
  `AuthService` (`me`), never their repositories.
  **fixtures ↔ umpires cycle broken via a port:** `FixtureService` exposes `attachUmpires(port)`
  (an optional `UmpireSyncPort`), wired in `fixtures.controller` after both services are built;
  on reschedule it calls `umpires.syncFixtureWindow` (realigns denormalized windows; GiST is the
  backstop if a move double-books), and on cancel `umpires.releaseFixture` (live assignments →
  `WITHDRAWN`). Shared DTOs in `dto/umpire.dto.ts` (+ `PublicUmpireAssignment` type). Web:
  `features/umpires` (`MyAssignments` apply/withdraw; `FixtureUmpires` per-fixture organizer
  panel with accept/decline + direct-assign, embedded in the tournament fixtures list).
  15 service unit tests.

- **Phase 9 — Results & Standings: DONE.** `modules/results` (repository/service/controller/
  routes/mapper) under `/api/results`. Organizer (owner of the fixture's tournament) or
  `PLATFORM_ADMIN` enters a team-level `Result` per fixture via an **upsert** (`PUT /fixture/
  :fixtureId`; `@@unique(fixtureId)`, one per fixture) — runs/wickets/overs + `ResultOutcome`; a
  `WIN` requires `winnerTeamId` matching the fixture home/away (else 400), every other outcome
  clears it. Entry marks the fixture `COMPLETED` (`FixtureService.markCompleted`, new idempotent
  cross-module setter — bypasses the state machine) and **recomputes the whole tournament's
  `Standing` table** from all its results (delete + `createMany` in one txn → no stale rows;
  "standings always recomputed", PRD critical constraint #4). Points come from the tournament's
  configurable `pointsWin/Tie/NoResult/Loss`; WIN→won/lost, TIE|DRAW→tied, NO_RESULT|ABANDONED→
  noResult. NRR is a simplified net run rate (overs converted from cricket `X.Y` balls; null when
  a team has no innings figures); rows ranked by points then NRR. Public reads: `GET /fixture/
  :fixtureId` (result or null) and `GET /tournament/:tournamentId/standings` (404 if the
  tournament isn't public). Notifies both teams' managers on entry. **Cross-module rule honored**
  — depends on `FixtureService` (`getPublic`/`markCompleted`), `TournamentService`
  (`getById`/`getPublic` for the points config), `TeamService.getInternal`, never their
  repositories. Shared DTOs in `dto/result.dto.ts` (+ `PublicResult`/`PublicStanding`/
  `TournamentStandings` types). Web: `features/results` (`FixtureResult` entry/display panel per
  fixture; `StandingsTable` public table on the tournament page). Entering a result on a
  `CANCELLED` fixture → 409 (guarded, since completion bypasses the state machine). 11 service
  unit tests.

- **Phase 10 — Notifications: DONE.** Reader surface added to `modules/notifications` alongside
  the Phase-1 writer (`NotificationService.notify`, untouched — kept its positional constructor
  since ~6 modules build it). New `NotificationRepository` + `NotificationFeedService`
  (deps-object) under `/api/notifications`, all `app.authenticate`-guarded and **self-scoped**
  (`actor.sub`): `GET /` (own feed, paginated, optional `status` filter, newest-first),
  `GET /unread-count`, `POST /read-all`, `POST /:id/read`. Mark-read is idempotent; addressing
  another user's notification returns **404** (scoped `findByIdForUser`, no existence leak).
  Shared DTOs in `dto/notification.dto.ts` (+ `PublicNotification`/`PaginatedNotifications`/
  `UnreadCount` types). No cross-module service deps (reads/writes its own rows). Web:
  `features/notifications` (`Notifications` feed page with per-row + all mark-read; header
  `NotificationsLink` with a polled unread badge). 7 service unit tests.

**BUILD COMPLETE — all 11 phases (0–10) shipped.** Remaining work is the live-Postgres smoke
test of the raw-SQL critical constraints + end-to-end flows (blocked locally: no Docker).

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
