# NForce Arena

Cricket Tournament Management Platform — _From Requirements to Release Confidence._

A modular-monolith web platform for running cricket tournaments end-to-end:
tournaments, registrations, teams, grounds, bookings, fixtures, umpires, results,
and standings, with public browsing and multi-role auth.

## Stack

| Layer     | Technology                                |
| --------- | ----------------------------------------- |
| Frontend  | React + Vite (`apps/web`)                 |
| Backend   | Node.js + Fastify + TypeScript (`apps/api`) |
| ORM       | Prisma                                    |
| Database  | PostgreSQL                                |
| Shared    | Zod DTOs / types (`packages/shared`)      |

## Monorepo layout

```
apps/api        Fastify backend (feature-first modules, clean architecture)
apps/web        React + Vite frontend
packages/shared Zod DTOs + enums shared by api and web
docs/           PRD and design docs
```

## Quick start

```bash
# 1. Install everything (npm workspaces)
npm install

# 2. Configure env
cp .env.example .env        # then edit secrets

# 3. Start Postgres
npm run db:up

# 4. Run migrations + seed (see apps/api/prisma/MIGRATIONS.md for the
#    critical-constraints step)
npm run prisma:migrate
npm run seed

# 5. Run both apps
npm run dev:api             # http://localhost:4000
npm run dev:web             # http://localhost:5173
```

## Critical database constraints

Three invariants are enforced in Postgres (not Prisma) — see
`apps/api/prisma/manual/critical_constraints.sql`:

1. No double-booked grounds (GiST exclusion on overlapping confirmed bookings)
2. No double-booked umpires (GiST exclusion on overlapping accepted assignments)
3. One active registration per player, per tournament (partial unique index)

## Build order

See `docs/` and the approved plan. Phases: Auth → Tournaments → Registrations →
Teams/Rosters → Grounds → Bookings → Fixtures → Umpires → Results/Standings →
Notifications.
