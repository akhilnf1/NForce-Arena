# Database migrations

> **Status:** migrations are now **committed** under `migrations/` — `..._init`
> (generated offline via `prisma migrate diff --from-empty --to-schema-datamodel`)
> and `..._critical_constraints` (the raw SQL below). Deploy anywhere with
> `npm run prisma:deploy` (`prisma migrate deploy`). The CI `db-verify` job applies
> and smoke-tests them against a live Postgres. The first-time walkthrough below is
> retained for regenerating from scratch.

## First-time setup

```bash
# 1. Start Postgres (from repo root)
npm run db:up

# 2. Install deps (from repo root)
npm install

# 3. Generate the initial migration from schema.prisma
npm run prisma:migrate --workspace @nforce/api -- --name init

# 4. Create an empty follow-up migration for the critical constraints
npx --workspace @nforce/api prisma migrate dev --create-only --name critical_constraints

# 5. Paste prisma/manual/critical_constraints.sql into the newly-created
#    migrations/<timestamp>_critical_constraints/migration.sql, then apply:
npm run prisma:migrate --workspace @nforce/api

# 6. Seed baseline data (roles + platform admin)
npm run seed --workspace @nforce/api
```

## Why the constraints are hand-written

Prisma does not support:

- **`EXCLUDE USING gist (...)`** — used for ground and umpire double-booking
  prevention (overlapping time ranges), and
- **partial unique indexes** (`CREATE UNIQUE INDEX ... WHERE ...`) — used for the
  "one active registration per player, per tournament" rule.

They must be added via raw SQL in a Prisma migration. The canonical SQL lives in
`prisma/manual/critical_constraints.sql`. Prisma tracks the migration once
applied, so `prisma migrate deploy` reproduces it in every environment.

## Error mapping

When these constraints reject a write, Postgres raises:

- `23P01` (`exclusion_violation`) — double-booked ground / umpire
- `23505` (`unique_violation`) — second active registration

The service layer catches these and returns `409 Conflict` (see
`src/lib/errors.ts` and each module's service).
