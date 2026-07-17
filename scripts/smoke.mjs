// Live-Postgres smoke test — verifies the things unit tests can't:
//   1. the app boots and talks to a real Postgres (readiness),
//   2. the full auth stack works (argon2 verify + JWT sign) via the seeded admin,
//   3. the three raw-SQL CRITICAL CONSTRAINTS actually reject at the DB level.
//
// Run against a live DB (DATABASE_URL + JWT_SECRET set), AFTER `prisma migrate
// deploy` + `seed`:  node scripts/smoke.mjs
import assert from 'node:assert/strict';

const { buildApp } = await import('../apps/api/dist/app.js');
const app = await buildApp();

let failures = 0;
let uid = 0;
const check = async (name, fn) => {
  try {
    await fn();
    console.log('  ✓', name);
  } catch (e) {
    failures++;
    console.error('  ✗', name, '\n     ', e.message);
  }
};

try {
  const prisma = app.prisma;
  const mkUser = (prefix) =>
    prisma.user.create({
      data: { email: `${prefix}-${uid++}-${Date.now()}@smoke.dev`, passwordHash: 'x', firstName: 'T', lastName: 'U' },
    });

  // 1. Readiness — proves DB connectivity (runs SELECT 1).
  await check('GET /api/health/ready -> 200', async () => {
    const r = await app.inject({ method: 'GET', url: '/api/health/ready' });
    assert.equal(r.statusCode, 200, `got ${r.statusCode}: ${r.body}`);
  });

  // 2. Auth — seeded platform admin can log in (argon2 + JWT + DB read).
  await check('POST /api/auth/login (seeded admin) -> 200 + accessToken', async () => {
    const email = (process.env.SEED_ADMIN_EMAIL ?? 'admin@nforcearena.dev').toLowerCase();
    const password = process.env.SEED_ADMIN_PASSWORD ?? 'ChangeMe123!';
    const r = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email, password } });
    assert.equal(r.statusCode, 200, `got ${r.statusCode}: ${r.body}`);
    assert.ok(JSON.parse(r.body).accessToken, 'no accessToken in response');
  });

  // 3. Critical constraint #1 — one active registration per player/tournament
  //    (partial unique index `one_active_registration_per_player`).
  await check("partial unique index rejects a 2nd ACTIVE registration", async () => {
    const org = await mkUser('org');
    const player = await mkUser('player');
    const t = await prisma.tournament.create({
      data: { name: 'Smoke', organizerId: org.id, startDate: new Date('2027-01-01'), endDate: new Date('2027-01-10') },
    });
    await prisma.registration.create({ data: { tournamentId: t.id, playerId: player.id, status: 'ACTIVE' } });
    await assert.rejects(
      prisma.registration.create({ data: { tournamentId: t.id, playerId: player.id, status: 'ACTIVE' } }),
      // Prisma maps the 23505 unique violation to P2002 (message omits the raw
      // index name); the GiST exclusions below surface unmapped, carrying it.
      (e) => e.code === 'P2002' || String(e).includes('one_active_registration_per_player'),
      'expected the partial unique index to reject the 2nd ACTIVE registration',
    );
  });

  // 4. Critical constraint #2 — no double-booked ground
  //    (GiST exclusion `no_double_booked_ground` over overlapping CONFIRMED).
  await check("GiST exclusion rejects overlapping CONFIRMED bookings", async () => {
    const owner = await mkUser('owner');
    const g = await prisma.ground.create({ data: { ownerId: owner.id, name: 'Ground' } });
    const base = { groundId: g.id, requestedById: owner.id, status: 'CONFIRMED' };
    await prisma.groundBooking.create({
      data: { ...base, startTime: new Date('2027-02-01T10:00:00Z'), endTime: new Date('2027-02-01T12:00:00Z') },
    });
    await assert.rejects(
      prisma.groundBooking.create({
        data: { ...base, startTime: new Date('2027-02-01T11:00:00Z'), endTime: new Date('2027-02-01T13:00:00Z') },
      }),
      (e) => String(e).includes('no_double_booked_ground'),
      'expected the GiST exclusion to reject the overlapping CONFIRMED booking',
    );
  });

  // 5. Critical constraint #3 — no double-booked umpire
  //    (GiST exclusion `no_double_booked_umpire` over overlapping ACCEPTED).
  await check("GiST exclusion rejects an umpire ACCEPTED for overlapping fixtures", async () => {
    const org = await mkUser('org');
    const ump = await mkUser('umpire');
    const t = await prisma.tournament.create({
      data: { name: 'Smoke2', organizerId: org.id, startDate: new Date('2027-03-01'), endDate: new Date('2027-03-10') },
    });
    const f1 = await prisma.fixture.create({
      data: { tournamentId: t.id, scheduledStart: new Date('2027-03-01T10:00:00Z'), scheduledEnd: new Date('2027-03-01T12:00:00Z') },
    });
    const f2 = await prisma.fixture.create({
      data: { tournamentId: t.id, scheduledStart: new Date('2027-03-01T11:00:00Z'), scheduledEnd: new Date('2027-03-01T13:00:00Z') },
    });
    await prisma.umpireAssignment.create({
      data: { fixtureId: f1.id, umpireId: ump.id, role: 'MAIN', status: 'ACCEPTED', startTime: f1.scheduledStart, endTime: f1.scheduledEnd },
    });
    await assert.rejects(
      prisma.umpireAssignment.create({
        data: { fixtureId: f2.id, umpireId: ump.id, role: 'MAIN', status: 'ACCEPTED', startTime: f2.scheduledStart, endTime: f2.scheduledEnd },
      }),
      (e) => String(e).includes('no_double_booked_umpire'),
      'expected the GiST exclusion to reject the double-booked umpire',
    );
  });
} finally {
  await app.close();
}

if (failures > 0) {
  console.error(`\nSmoke test FAILED (${failures} check(s) failed)`);
  process.exit(1);
}
console.log('\nSmoke test passed ✓');
