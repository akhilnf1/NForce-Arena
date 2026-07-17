-- ===========================================================================
-- NForce Arena — CRITICAL CONSTRAINTS
-- ---------------------------------------------------------------------------
-- Prisma cannot express EXCLUDE constraints or partial (WHERE) unique indexes.
-- After `prisma migrate dev --name init` generates the base tables, create a
-- follow-up migration and paste this SQL into it:
--
--   npx prisma migrate dev --create-only --name critical_constraints
--   # then copy this file's contents into the generated migration.sql
--   npx prisma migrate dev
--
-- See MIGRATIONS.md for the full walkthrough.
-- ===========================================================================

-- Required for GiST exclusion over equality (=) + range overlap (&&).
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- (1) No double-booked grounds:
--     no two CONFIRMED bookings on the same ground may overlap in time.
ALTER TABLE "GroundBooking"
  ADD CONSTRAINT no_double_booked_ground
  EXCLUDE USING gist (
    "groundId" WITH =,
    tsrange("startTime", "endTime", '[)') WITH &&
  ) WHERE (status = 'CONFIRMED');

-- (2) No double-booked umpires:
--     an umpire cannot be ACCEPTED for two overlapping fixtures.
ALTER TABLE "UmpireAssignment"
  ADD CONSTRAINT no_double_booked_umpire
  EXCLUDE USING gist (
    "umpireId" WITH =,
    tsrange("startTime", "endTime", '[)') WITH &&
  ) WHERE (status = 'ACCEPTED');

-- (3) One active registration per player, per tournament.
CREATE UNIQUE INDEX one_active_registration_per_player
  ON "Registration" ("tournamentId", "playerId")
  WHERE (status = 'ACTIVE');
