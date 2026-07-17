# NForce Arena — Progress

_Last updated: 2026-07-17 (all feature phases shipped + deployment prep — single-deployable image, committed migrations, Render blueprint, CI live-DB job)_

Cricket Tournament Management Platform (modular monolith). Built **phase-by-phase**
against the PRD §6 module order. This file tracks what's done, the current state, and
what's next. Durable working conventions live in [`CLAUDE.md`](./CLAUDE.md); the full
product spec is in [`docs/PRD.md`](./docs/PRD.md).

## At a glance

- **Accomplished:** **all 11 phases shipped** — scaffold/infra (P0) plus 10 feature modules:
  **Auth** (P1), **Tournaments** (P2), **Registrations** (P3), **Teams & Rosters** (P4),
  **Grounds** (P5), **Bookings** (P6), **Fixtures** (P7), **Umpires** (P8), **Results &
  Standings** (P9), **Notifications** (P10). Each is full-stack: shared Zod DTOs → Fastify
  service/repository → React + TanStack Query UI, with RBAC, auditing, and notifications wired in.
- **Current state:** CI gate is **green** — typecheck + lint + **119 unit tests** pass across
  all workspaces. Deployment is now wired: **single-deployable** (API serves the built SPA),
  a multi-stage `Dockerfile`, committed Prisma migrations (init + critical constraints),
  a `render.yaml` blueprint, and a **Postgres-backed CI `db-verify` job** that applies
  migrations, seeds, and runs `scripts/smoke.mjs` (readiness + auth + the three critical
  constraints). This closes the "never run against a live Postgres" gap in CI (still no
  local Docker on this machine).
- **Next:** deploy the Render blueprint (set `RESEND_API_KEY` + `WEB_ORIGIN`); build/run the
  Docker image once on a Docker-capable box to confirm argon2/Prisma engine + the CI
  `db-verify` job goes green on the first push.

## Build order (PRD §6)

Users & Auth → Tournaments → Registrations → Teams/Rosters → Grounds →
Bookings → Fixtures → Umpires → Results/Standings → Notifications. **✅ all shipped**

| Phase | Module | Status |
|------:|--------|--------|
| 0 | Scaffold / infra | ✅ Done |
| 1 | Users & Auth | ✅ Done |
| 2 | Tournaments | ✅ Done |
| 3 | Registrations | ✅ Done |
| 4 | Teams & Rosters | ✅ Done |
| 5 | Grounds | ✅ Done |
| 6 | Bookings | ✅ Done |
| 7 | Fixtures | ✅ Done |
| 8 | Umpires | ✅ Done |
| 9 | Results & Standings | ✅ Done |
| 10 | Notifications | ✅ Done |

---

## What we've accomplished

### Phase 0 — Scaffold ✅
- npm-workspaces monorepo: `apps/api` (Fastify 5 + TS ESM), `apps/web` (React 18 + Vite +
  TanStack Query), `packages/shared` (`@nforce/shared` — Zod DTOs + enums).
- Full Prisma schema (15 PRD tables + enums, `AuthToken`, configurable standings-points
  on `Tournament`), infra plugins (prisma, auth/JWT + RBAC), env-driven email/storage
  adapters, health endpoints, idempotent seed (6 roles + platform admin), CI gate.
- 3 raw-SQL critical constraints documented (`prisma/manual/critical_constraints.sql`).

### Phase 1 — Users & Auth ✅
- `modules/auth` (repository/service/controller/routes/mapper) + cross-cutting
  `modules/audit` (`writeAudit`, best-effort) and `modules/notifications`.
- `/api/auth`: `register`, `login`, `verify-email`, `resend-verification`,
  `request-password-reset`, `reset-password`, plus auth-guarded `GET/PATCH /me`.
- Argon2 passwords; SHA-256-hashed single-use tokens with TTL; no account enumeration.
- Web `features/auth` (`AuthProvider`/`useAuth`, token in localStorage). 8 service tests.

### Phase 2 — Tournaments ✅
**Shared contracts** (`packages/shared`)
- `dto/tournament.dto.ts` — create/update/list-query/transition Zod schemas with
  cross-field refines (start < end, minAge ≤ maxAge, registration window ordering).
- `types/tournament.ts` — `PublicTournament`, `PaginatedTournaments` (barrel-exported).

**Backend** (`apps/api/src/modules/tournaments/`, mirrors the auth module layering)
- Owner-scoped writes (`assertCanManage`) with `PLATFORM_ADMIN` override.
- **Guarded 7-status state machine** via `transition(action)`:
  `DRAFT→PUBLISHED→REGISTRATION_OPEN→REGISTRATION_CLOSED→IN_PROGRESS→COMPLETED`, with
  `CANCELLED` reachable from any non-terminal status; invalid transitions → **409**.
- Draft-only full edit + hard delete; after publish only safe fields
  (description/location/points) are editable and delete → 409 (cancel instead).
- Public browse (`GET /`, `GET /:id`) always excludes DRAFT; owner views at
  `GET /mine`, `GET /mine/:id`. Registered under `/api/tournaments`.
- Audits create/update/transition/delete via `writeAudit`.
- **9 service unit tests** (in-memory fake repo): create, ownership 403, admin override,
  draft-only delete, locked-field rejection, full valid machine, invalid transition,
  public DRAFT exclusion, `listMine`.

**Frontend** (`apps/web/src/features/tournaments/`)
- `api.ts` + TanStack Query `hooks.ts`; public `TournamentList` (status/format/search +
  pagination) and `TournamentDetail` (owner manage/transition controls); organizer
  `MyTournaments` dashboard; status-aware create/edit `TournamentForm`.
- react-router wired in `App.tsx` / `main.tsx` (nav, organizer-gated routes).

### Phase 3 — Registrations ✅
**Shared contracts** — `dto/registration.dto.ts` (`createRegistrationSchema` +
list-query) and `types/registration.ts` (`PublicRegistration` with embedded minimal
player identity, `PaginatedRegistrations`).

**Backend** (`apps/api/src/modules/registrations/`)
- Player self-registration with an **eligibility gate**: tournament must be
  `REGISTRATION_OPEN`, within the registration window, and the player's age as-of
  `startDate` within `minAge`/`maxAge`. Service-level duplicate guard (no second
  PENDING/ACTIVE); the partial unique index (`WHERE status='ACTIVE'`) is the DB backstop → 409.
- **Approval flow**: `PENDING → ACTIVE` (approve) / `REJECTED` (reject) by the tournament
  owner or `PLATFORM_ADMIN`; player/admin withdraw PENDING/ACTIVE → `WITHDRAWN`.
- Endpoints under `/api/registrations`: `POST /`, `GET /mine`, `POST /:id/withdraw`;
  `GET /tournament/:tournamentId`, `POST /:id/approve|reject`. Notifies player + organizer.
- **Cross-module rule honored** — depends on `TournamentService` (`getById`) and
  `AuthService` (`me` for DOB), never their repositories.
- **12 service unit tests** (fakes for repo + cross-module services): register
  open/closed/window/age/duplicate, approve, admin-override, non-owner 403, non-pending
  409, reject, withdraw ownership, list guards.

**Frontend** (`apps/web/src/features/registrations/`) — register button + organizer
review panel (approve/reject) on `TournamentDetail`; `My registrations` page with
withdraw; nav + route wired.

### Phase 4 — Teams & Rosters ✅
**Shared contracts** — `dto/team.dto.ts` (`createTeamSchema`, `updateTeamSchema` with a
nullable `tournamentId` link, `inviteToRosterSchema`, list-query schemas) and
`types/team.ts` (`PublicTeam` with embedded manager + roster, `PublicRosterEntry` with
embedded player and an optional `team` ref for player-centric views, `PaginatedTeams`).

**Backend** (`apps/api/src/modules/teams/`, mirrors the registrations module layering)
- `TEAM_MANAGER` (or `PLATFORM_ADMIN`) team CRUD; owner-scoped writes via
  `assertCanManage`; team detail also visible to a player on its roster. Deleting a team
  cascades the roster and nulls its registration/fixture links.
- **Roster invitation flow** with a guarded status machine: invite → `INVITED`
  (re-inviting a `DECLINED`/`REMOVED` player reuses the row; an already `INVITED`/`ACTIVE`
  player → 409, with the `@@unique([teamId, playerId])` index as the DB backstop); player
  accept → `ACTIVE` (+ `joinedAt`); player decline → `DECLINED`; manager remove →
  `REMOVED`. Wrong-actor responses → 403, wrong-status transitions → 409.
- Endpoints under `/api/teams`: `POST /`, `GET /mine`, `GET /:id`, `PATCH /:id`,
  `DELETE /:id`; `POST /:id/roster`, `POST /:id/roster/:rosterId/remove`; player-centric
  `GET /roster/mine`, `POST /roster/:rosterId/accept|decline` (static routes declared
  first so find-my-way resolves them ahead of `/:id`). Notifies the invited player and
  the manager on accept/decline/remove.
- **Cross-module rule honored** — depends on `TournamentService` (`getById`, to validate a
  tournament link) and `AuthService` (`me`, to validate the invited player), never their
  repositories.
- **16 service unit tests** (fakes for repo + cross-module services): create, tournament-
  link validation, listMine, detail visibility (manager/member/403), rename + link/unlink,
  delete guards, invite + notify, duplicate 409, re-invite after decline, accept (+ 403 /
  409), decline + notify, remove (+ 403), listMyRoster, admin override.

**Frontend** (`apps/web/src/features/teams/`) — `My teams` (list + inline create),
`Team detail` (roster table + remove + invite form, manager-gated), `My invitations`
(accept/decline). TanStack Query hooks; nav + routes wired in `App.tsx`
(`TeamManagerRoute` gate for `/teams/mine`).

### Phase 5 — Grounds ✅ (latest milestone)
**Shared contracts** — `dto/ground.dto.ts` (`createGroundSchema`, `updateGroundSchema`
with nullable clearable fields + a `status` toggle, list-query schema) and
`types/ground.ts` (`PublicGround` with embedded owner identity, `PaginatedGrounds`).

**Backend** (`apps/api/src/modules/grounds/`, mirrors the tournaments module layering)
- `GROUND_OWNER` (or `PLATFORM_ADMIN`) ground CRUD; owner-scoped writes via
  `assertCanManage`. Grounds default to `ACTIVE`; the owner flips to `INACTIVE` (and back)
  through `update` — no separate state machine. Delete is a hard delete (a ground with
  Phase 6 bookings will raise a Postgres FK violation → 409 via the error handler).
- Public browse (`GET /`, `GET /:id`) exposes only `ACTIVE` grounds; owner views at
  `GET /mine`, `GET /mine/:id` span all statuses (static `/mine*` routes declared before
  `/:id`). Registered under `/api/grounds`. Audits create/update/delete via `writeAudit`.
- Cross-module `getById` (no status filter) is provided for **Phase 6 bookings**; the
  module has no cross-module service deps of its own (the owner is the actor).
- **10 service unit tests** (in-memory fake repo): create defaults to ACTIVE, update +
  clear-nullable, deactivate, non-owner update/delete 403, admin override, `listMine`
  (all statuses), public browse ACTIVE-only, public detail 404 on INACTIVE vs owner
  `getOwn`, owner-detail 403.

**Frontend** (`apps/web/src/features/grounds/`) — public `GroundList` (search +
pagination, ACTIVE only); `MyGrounds` owner dashboard (register form + per-row
activate/deactivate + delete). TanStack Query hooks; nav + `GroundOwnerRoute`-gated
`/grounds/mine` route wired in `App.tsx`.

### Phase 6 — Bookings ✅ (latest milestone)
**Shared contracts** — `dto/booking.dto.ts` (`createBookingSchema` with a start<end
refinement + optional `tournamentId`, `listBookingsQuerySchema` with `status`/`groundId`
filters) and `types/booking.ts` (`PublicBooking` with embedded minimal ground + requester
identity, `PaginatedBookings`).

**Backend** (`apps/api/src/modules/bookings/`, mirrors the registrations module layering)
- Organizers request a time slot on a ground → `REQUESTED` (INACTIVE grounds rejected → 409;
  an optional tournament link is validated for ownership via `TournamentService.getById`).
  Ground owners (or `PLATFORM_ADMIN`) `confirm` → `CONFIRMED` / `reject` → `REJECTED`; the
  requester (or admin) `cancel`s a `REQUESTED`/`CONFIRMED` booking → `CANCELLED`. Wrong-actor
  → 403, wrong-status → 409.
- **First critical constraint in play** — on confirm, a service-level overlap guard
  (`findOverlappingConfirmed`, matching the half-open `[start, end)` range) rejects a slot
  that clashes with an existing `CONFIRMED` booking, and the **GiST exclusion constraint
  `no_double_booked_ground`** (critical constraint #1, raw SQL) is the DB backstop → 409
  (mapped from Postgres `23P01` by the error handler).
- Endpoints under `/api/bookings`: `POST /`, `GET /mine`, `POST /:id/cancel` (organizer/authed);
  `GET /incoming` (owner review queue, admin sees all), `POST /:id/confirm|reject` (owner);
  shared `GET /:id` (requester/owner/admin). Static `/mine`, `/incoming` declared before `/:id`.
  Notifies the ground owner on request/cancel and the requester on confirm/reject.
- **Cross-module rule honored** — depends on `GroundService.getById` (no status filter, added
  in Phase 5) and `TournamentService.getById`, never their repositories.
- **14 service unit tests** (fakes for repo + cross-module services): request + notify,
  INACTIVE-ground 409, tournament-link ownership 403, confirm, non-owner 403 + admin override,
  non-requested 409, overlap 409, adjacent-slot allowed, reject + notify, cancel (+ 403 / 409),
  detail access control, listMine, listIncoming owner-scoping (+ admin sees all).

**Frontend** (`apps/web/src/features/bookings/`) — `MyBookings` (organizer: request form with
ground + optional tournament selectors + start/end pickers, and own-bookings list with cancel);
`IncomingBookings` (ground-owner review queue with confirm/reject). TanStack Query hooks; nav +
`OrganizerRoute`/`GroundOwnerRoute`-gated `/bookings/mine` and `/bookings/incoming` routes in
`App.tsx`.

### Phase 7 — Fixtures ✅ (latest milestone)
**Shared contracts** — `dto/fixture.dto.ts` (`createFixtureSchema` / `updateFixtureSchema`
with start<end + distinct-team refinements, `transitionFixtureSchema`, `listFixturesQuerySchema`)
and `types/fixture.ts` (`PublicFixture` with embedded home/away team, ground, and booking refs;
`PaginatedFixtures`).

**Backend** (`apps/api/src/modules/fixtures/`, mirrors the bookings module layering)
- An `ORGANIZER` (owner of the tournament) or `PLATFORM_ADMIN` schedules matches within their
  tournament (`assertOwnsTournament`). Home/away teams are validated to belong to the same
  tournament (`Team.tournamentId` match, via the new `TeamService.getInternal`) and must differ;
  teams/ground are optional so a slot can be pencilled in before the pairing is known.
- **Guarded 4-status machine** via `transition(action)`: `SCHEDULED ↔ POSTPONED`,
  `SCHEDULED → COMPLETED`, and `→ CANCELLED` from either live status; invalid transitions → 409.
- **Booking link (second critical constraint back in play).** A fixture may sit on a
  `CONFIRMED` `GroundBooking` (`GroundBooking.fixtureId` unique link): the booking supplies the
  fixture's ground and its reserved window **mirrors** the fixture schedule. New cross-module
  `BookingService` methods drive this — `attachToFixture` (on schedule), `syncFixtureWindow`
  (on reschedule), `detachFixture` (on cancel/delete) — each re-running the overlap guard
  (`findOverlappingConfirmed`); the `no_double_booked_ground` GiST exclusion is the DB backstop → 409.
- Endpoints under `/api/fixtures`: `POST /`, `GET /mine`, `PATCH /:id`, `POST /:id/transition`,
  `DELETE /:id` (organizer/admin); public `GET /tournament/:tournamentId` (browse, 404 if the
  tournament isn't public) and `GET /:id`. Static `/mine`, `/tournament/:tournamentId` declared
  before `/:id`. Notifies both teams' managers on schedule/reschedule/transition.
- **Cross-module rule honored** — depends on `TournamentService` (`getById`/`getPublic`),
  `TeamService.getInternal`, `GroundService.getById`, and `BookingService`, never their repositories.
- **15 service unit tests** (fakes for repo + cross-module services): schedule + notify, ownership
  403, admin override, team-not-in-tournament 400, same-team 400, booking attach + ground derived,
  reschedule syncs the linked booking window, reschedule of an unlinked fixture doesn't sync,
  ground-change-with-booking 409, full status machine, invalid transition 409, cancel detaches the
  booking, delete releases the booking, public per-tournament list, `listMine` owner-scoping (+ admin
  sees all).

**Frontend** (`apps/web/src/features/fixtures/`) — `TournamentFixtures` panel embedded on
`TournamentDetail` (public schedule list for everyone; organizer schedule form with confirmed-booking
/ ground selectors + optional team ids and per-fixture transition/delete controls); `MyFixtures`
organizer overview across all their tournaments. TanStack Query hooks; nav + `OrganizerRoute`-gated
`/fixtures/mine` route wired in `App.tsx`.

### Phase 8 — Umpires ✅ (latest milestone)
**Shared contracts** — `dto/umpire.dto.ts` (`applyToFixtureSchema`, `assignUmpireSchema`,
`listAssignmentsQuerySchema`) and `types/umpire.ts` (`PublicUmpireAssignment` with embedded umpire
identity + minimal fixture ref; `PaginatedUmpireAssignments`).

**Backend** (`apps/api/src/modules/umpires/`, mirrors the bookings module layering)
- Two entry points fill a fixture's role slot: a `UMPIRE` **applies** (`POST /apply` → `APPLIED`)
  or the fixture's organizer **assigns** a specific umpire directly (`POST /assign` → `ACCEPTED`).
  The organizer (owner of the fixture's tournament) or `PLATFORM_ADMIN` `accept`s (`APPLIED →
  ACCEPTED`) / `decline`s (`APPLIED → DECLINED`); the umpire (or admin) `withdraw`s their
  `APPLIED`/`ACCEPTED` slot → `WITHDRAWN`. Wrong-actor → 403, wrong-status → 409.
- **Second critical constraint in play** — `startTime`/`endTime` are **denormalized from the
  fixture** on create; accept/assign run a service overlap guard (`findOverlappingAccepted`, the
  half-open `[start, end)` range) and the **GiST exclusion `no_double_booked_umpire`** (critical
  constraint #2, raw SQL, `WHERE status='ACCEPTED'`) is the DB backstop → 409 (`23P01`). The
  `@@unique([fixtureId, role])` index enforces one umpire per role slot (a filled slot → 409; a
  `DECLINED`/`WITHDRAWN` row is reused for a fresh applicant).
- Endpoints under `/api/umpires`: `POST /apply`, `GET /mine`, `POST /:id/withdraw`
  (umpire/authed); `POST /assign`, `GET /fixture/:fixtureId`, `POST /:id/accept|decline`
  (organizer); shared `GET /:id`. Static `/apply`, `/assign`, `/mine`, `/fixture/:fixtureId`
  before `/:id`. Notifies the organizer (apply/withdraw) and the umpire (assign/accept/decline).
- **Cross-module rule honored** — depends on `FixtureService.getPublic`, `TournamentService.getById`,
  and `AuthService.me`, never their repositories.
- **fixtures ↔ umpires cycle broken via a port** — the umpires service reads fixtures, so
  `FixtureService` can't depend on it at construction. Instead `FixtureService` exposes
  `attachUmpires(port)` (an optional `UmpireSyncPort`), wired in `fixtures.controller` after both
  are built. On reschedule `FixtureService.update` calls `umpires.syncFixtureWindow` (realigns the
  denormalized windows; the GiST exclusion is the backstop if a move double-books an umpire); on
  cancel it calls `umpires.releaseFixture` (live assignments → `WITHDRAWN`).
- **15 service unit tests** (fakes for repo + cross-module services): apply + notify, non-schedulable
  fixture 409, filled-slot 409 + other-role ok, declined-slot reuse, accept (+ 403 / admin override),
  non-applied 409, direct assign (+ missing-umpire 404), non-owner assign 403, overlapping-ACCEPTED
  409, withdraw (+ 403 / 409), detail access control, list guards, `syncFixtureWindow` realign + notify,
  `releaseFixture` withdraws live slots.

**Frontend** (`apps/web/src/features/umpires/`) — `MyAssignments` (umpire: apply to a fixture by id +
role, list own assignments with withdraw); `FixtureUmpires` (organizer per-fixture panel embedded in
the tournament fixtures list — the queue with accept/decline + a direct-assign form). TanStack Query
hooks; nav + `UmpireRoute`-gated `/umpires/mine` route wired in `App.tsx`.

### Phase 9 — Results & Standings ✅ (latest milestone)
**Shared contracts** — `dto/result.dto.ts` (`enterResultSchema` — outcome + optional
runs/wickets/overs, with refinements: a `WIN` needs a `winnerTeamId`, every other outcome forbids
one) and `types/result.ts` (`PublicResult`, `PublicStanding` with embedded team ref,
`TournamentStandings`).

**Backend** (`apps/api/src/modules/results/`, owns both the `Result` and `Standing` tables)
- The organizer (owner of the fixture's tournament) or `PLATFORM_ADMIN` enters a team-level result
  via an **upsert** (`PUT /fixture/:fixtureId`; `@@unique(fixtureId)`, one result per fixture).
  A `WIN`'s `winnerTeamId` must be the fixture's home or away team (else 400); the fixture must have
  both teams set (else 400). No ball-by-ball — runs/wickets/overs summary only.
- Entering a result **marks the fixture `COMPLETED`** (new idempotent `FixtureService.markCompleted`
  cross-module setter, bypassing the state machine) and **recomputes the whole tournament's
  `Standing` table** from all its results — delete + `createMany` in one transaction, so there are
  never stale rows (**"standings always recomputed"**, PRD critical constraint #4). Points come from
  the tournament's configurable `pointsWin/Tie/NoResult/Loss` (WIN→won/lost, TIE|DRAW→tied,
  NO_RESULT|ABANDONED→noResult); NRR is a simplified net run rate (cricket `X.Y` overs converted to
  true decimals, null when a team has no innings figures); rows ranked by points then NRR.
- Public reads: `GET /fixture/:fixtureId` (the result or null) and
  `GET /tournament/:tournamentId/standings` (404 if the tournament isn't public). Notifies both
  teams' managers on entry.
- **Cross-module rule honored** — depends on `FixtureService` (`getPublic`/`markCompleted`),
  `TournamentService` (`getById`/`getPublic`, for the points config), and `TeamService.getInternal`,
  never their repositories.
- **10 service unit tests** (fakes for repo + cross-module services): WIN completes + computes +
  notifies (incl. NRR), non-owner 403 / admin override, missing-team 400, bad-winner 400, TIE and
  NO_RESULT point buckets, upsert idempotency (a correction doesn't double-count), multi-fixture
  aggregation + points/NRR ranking (asserts the NRR tiebreak order, not just rank contiguity),
  cancelled-fixture 409, standings 404 on a non-public tournament, `getForFixture` null→value.

**Frontend** (`apps/web/src/features/results/`) — `FixtureResult` (per-fixture panel embedded in the
tournament fixtures list: shows the posted result to everyone; the organizer gets an enter/edit form
with outcome, winner, per-innings figures, and summary); `StandingsTable` (public points table on the
tournament page). TanStack Query hooks; result entry invalidates the fixtures + standings queries.

### Phase 10 — Notifications ✅ (latest milestone)
**Shared contracts** — `dto/notification.dto.ts` (`listNotificationsQuerySchema` — optional `status`
filter + pagination) and `types/notification.ts` (`PublicNotification`, `PaginatedNotifications`,
`UnreadCount`).

**Backend** (extends `apps/api/src/modules/notifications/` — the Phase-1 writer gains a reader)
- The write-side `NotificationService.notify` (in-app row + optional email, used by every other
  module) is **left untouched** — it kept its positional constructor since ~6 modules build it. The
  reader is a separate `NotificationFeedService` (deps-object) over a new `NotificationRepository`.
- All routes are `app.authenticate`-guarded and **self-scoped** to `actor.sub` — a user can only
  see or mutate their own notifications. `GET /` (own feed, newest-first, paginated, optional
  `status`), `GET /unread-count` (nav badge), `POST /read-all`, `POST /:id/read`. Mark-read is
  idempotent; addressing another user's notification returns **404** (scoped `findByIdForUser`, so
  existence isn't leaked).
- No cross-module service deps — it reads/writes only its own `Notification` rows.
- **7 service unit tests** (in-memory fake repo): own-feed scoping + newest-first, status filter,
  unread count, mark-one-read (sets `readAt`), idempotent re-read, cross-user 404 (no leak, target
  untouched), mark-all-read count + leaves other users alone.

**Frontend** (`apps/web/src/features/notifications/`) — `Notifications` feed page (All/Unread/Read
filter, per-row "mark read" + "mark all read"); a header `NotificationsLink` showing a polled unread
badge (60s `refetchInterval`), on the nav for any signed-in user. TanStack Query hooks; mutations
invalidate the feed + badge. `AuthedRoute`-gated `/notifications` route wired in `App.tsx`.

### Deployment prep ✅ (Render · single deployable · Resend)
- **`@nforce/shared` runtime fix** — the package now builds to JS and its `exports` map
  serves types from `src` / JS from `dist`, so the compiled API runs under plain `node`
  (previously it exported raw `.ts`, which only worked under `tsx`). Root build order is
  explicit `shared → api → web`, with `predev`/`pretest` hooks building shared first.
- **API serves the SPA** — `@fastify/static` + an SPA fallback in `app.ts` (non-`/api`
  GETs → `index.html`; `/api/*` misses stay JSON 404), gated on a new `WEB_DIST_DIR`
  env. Helmet CSP tuned for the Vite bundle (`style-src 'unsafe-inline'`).
- **Resend email** — `ResendEmailProvider.send()` now does a real HTTP send via `fetch`;
  `config.ts` fails fast at boot if `EMAIL_PROVIDER=resend` without `RESEND_API_KEY`.
- **Migrations committed** — `apps/api/prisma/migrations/` now holds `..._init` (generated
  offline via `prisma migrate diff`) + `..._critical_constraints` (the 3 raw-SQL constraints
  + `btree_gist`) + `migration_lock.toml`. Prod applies via `prisma migrate deploy`.
- **Container + platform** — multi-stage `Dockerfile` (node:20 → node:20-slim, single image
  serving API+web), `.dockerignore`, and a `render.yaml` blueprint (Docker web service +
  managed Postgres 16, pre-deploy `migrate deploy` + `seed`, health check `/api/health/ready`).
- **CI live-DB job** — a `db-verify` job (`postgres:16` service) applies migrations, seeds,
  builds, and runs `scripts/smoke.mjs`: readiness, seeded-admin login, and the three
  critical constraints rejecting at the DB level (409 backstops). Verified locally: shared
  resolution under plain node, static/SPA/CSP serving via inject, Resend send/failure paths,
  fail-fast config, and offline migration generation. Docker build + the `db-verify` run
  itself execute on a Docker/CI environment (no local Docker here).

---

## Current state

- **CI gate green:** `npm run typecheck` · `npm run lint` · `npm run test` all pass
  across every workspace (119 unit tests: 8 auth + 9 tournaments + 12 registrations +
  16 teams + 10 grounds + 14 bookings + 15 fixtures + 15 umpires + 11 results +
  7 notifications + 2 config).
- **Live-DB verification is now automated in CI** (the `db-verify` job) via
  `scripts/smoke.mjs`: readiness, seeded-admin login, and the three critical constraints
  rejecting at the DB level. The broader per-endpoint walkthrough (below) is still worth a
  manual pass on the first real deploy. No Docker on this machine, so the Docker build and
  the `db-verify` job run on CI / a Docker-capable box.
- API endpoints live under `/api`; the web dev server proxies `/api` → `:4000`, and in
  production the API serves the built SPA directly (single deployable).

### How to run locally (dev)
```
npm install
npm run db:up && npm run prisma:migrate && npm run seed   # requires Docker
npm run dev:api      # :4000
npm run dev:web      # :5173
npm run typecheck && npm run lint && npm run test          # CI gate
```

### How to run in production mode (single deployable)
```
npm ci
npm run prisma:generate --workspace @nforce/api
npm run build                                    # shared -> api -> web
npm run prisma:deploy --workspace @nforce/api    # apply committed migrations
npm run seed --workspace @nforce/api
WEB_DIST_DIR=$PWD/apps/web/dist DATABASE_URL=... JWT_SECRET=... \
  node apps/api/dist/server.js                   # API serves /api + the SPA on :4000
# Or containerized:  docker build -t nforce-arena .  &&  docker run -p 4000:4000 --env-file .env nforce-arena
```

---

## Next steps

### Immediate — deploy
1. Push to `main` (or open a PR) → confirm the CI **`db-verify`** job goes green
   (migrations apply, seed runs, `scripts/smoke.mjs` passes).
2. On a Docker-capable box, `docker build .` and run the image with real env to confirm
   `argon2` + the Prisma engine work in `node:20-slim`, and the SPA + `/api` both serve.
3. Deploy the **`render.yaml`** blueprint: create the Postgres, set `RESEND_API_KEY` and
   `WEB_ORIGIN` (the service URL), let the pre-deploy `migrate deploy` + `seed` run, and
   verify the health check (`/api/health/ready`) passes.

### Optional — manual end-to-end walkthrough (first real deploy)
The core DB-only behaviors are covered by `scripts/smoke.mjs`; this fuller per-endpoint
walkthrough is still worth one manual pass against the live environment:
- Register/login an `ORGANIZER`; `POST /api/tournaments` → 201 DRAFT; `publish` then
  `openRegistration`. Verify invalid transition → 409, post-publish locked-field edit →
  400, post-publish delete → 409, cross-organizer write → 403.
- As a `PLAYER`, `POST /api/registrations` → 201 PENDING; confirm age/window/status gates
  reject appropriately; a duplicate → 409. As the organizer, `approve` → ACTIVE; a second
  ACTIVE for the same player → 409 (partial unique index). `withdraw` as the player.
- As a `TEAM_MANAGER`, `POST /api/teams` → 201; invite a player → INVITED; as the player,
  `accept` → ACTIVE; re-invite a declined player (row reused); an already-active invite →
  409 (`@@unique([teamId, playerId])`); manager `remove` → REMOVED.
- As a `GROUND_OWNER`, `POST /api/grounds` → 201 ACTIVE; confirm it appears in the public
  browse (`GET /api/grounds`); `PATCH` status → INACTIVE and confirm it drops from the
  public list but is still visible at `GET /mine`; cross-owner write → 403.
- As an `ORGANIZER`, `POST /api/bookings` against an ACTIVE ground → 201 REQUESTED (an
  INACTIVE ground → 409). As the `GROUND_OWNER`, `GET /api/bookings/incoming` shows it;
  `confirm` → CONFIRMED. **Confirm a second overlapping slot → 409** (service guard, with the
  `no_double_booked_ground` GiST exclusion as the DB backstop); a non-overlapping/adjacent slot
  confirms fine. `reject` a request; `cancel` as the requester → CANCELLED; cross-owner
  confirm → 403.
- As an `ORGANIZER`, `POST /api/fixtures` in your tournament → 201 SCHEDULED. Confirm a team
  from another tournament → 400, home == away → 400, cross-organizer schedule → 403. Attach a
  `CONFIRMED` booking (`bookingId`) → the fixture inherits the booking's ground and the booking
  window mirrors the fixture. **Reschedule** (`PATCH`) → the linked booking's window moves with
  it; a move that overlaps another `CONFIRMED` slot → 409 (service guard + GiST backstop). Walk
  the status machine (`postpone`/`resume`/`complete`/`cancel`, invalid → 409); `cancel`/`DELETE`
  releases the booking (`fixtureId` cleared). Confirm the public `GET /api/fixtures/tournament/:id`
  and `GET /api/fixtures/:id` expose the schedule.
- As a `UMPIRE`, `POST /api/umpires/apply` for a `SCHEDULED` fixture → 201 APPLIED (a
  filled role slot → 409; a `COMPLETED`/`CANCELLED` fixture → 409). As the `ORGANIZER`,
  `GET /api/umpires/fixture/:fixtureId` shows the queue; `accept` → ACCEPTED / `decline` →
  DECLINED; a cross-organizer accept → 403. `POST /api/umpires/assign` places an umpire straight
  to ACCEPTED. **Accept/assign the same umpire into a second overlapping fixture → 409** (service
  guard, with the `no_double_booked_umpire` GiST exclusion as the DB backstop). Reschedule the
  fixture (`PATCH /api/fixtures/:id`) → the umpire's denormalized `startTime`/`endTime` move with
  it (a move that double-books an accepted umpire → 409); `cancel` the fixture → its live
  assignments flip to WITHDRAWN. `withdraw` as the umpire → WITHDRAWN.
- As an `ORGANIZER`, `PUT /api/results/fixture/:fixtureId` with `{outcome:'WIN', winnerTeamId}` →
  200; the fixture flips to COMPLETED and `GET /api/results/tournament/:id/standings` shows the two
  teams with points (W=2/L=0 by default) and NRR when runs+overs are supplied. Re-`PUT` a
  correction → standings recompute (no double-count). A WIN whose winner isn't home/away → 400; a
  cross-organizer entry → 403; entering on a fixture missing a team → 400.
- Throughout, confirm each action wrote an `AuditLog` row **and** the expected `Notification`
  rows; then as the recipient, `GET /api/notifications` lists them, `GET /api/notifications/unread-count`
  is non-zero, `POST /api/notifications/:id/read` and `/read-all` clear them, and another user's
  notification returns 404. Walk the whole web UI end-to-end.

### Feature build complete 🎉
All 11 phases (0–10) are shipped and unit-verified. The only outstanding work is the live-DB
smoke test above (blocked locally — no Docker). Beyond that, the deferred/nice-to-have items are:
per-innings scorecards and richer player-stat aggregates (MVP keeps results team-level), and the
Azure provider migration (already config-only via the email/storage adapters).

### Assumptions confirmed during the build (from `CLAUDE.md`)
- Results are team-level summaries, not ball-by-ball; player stats are derived aggregates.
- Standings points configurable per tournament (default W=2/T=1/NR=1/L=0); NRR may be null.
- Users may hold multiple roles; RBAC checks "has role X".
