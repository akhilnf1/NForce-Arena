import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import type { CreateTournamentInput } from '@nforce/shared';
import { TournamentService } from '../src/modules/tournaments/tournaments.service.js';
import type { TournamentEntity, TournamentRepository, ListArgs } from '../src/modules/tournaments/tournaments.repository.js';
import type { AuthUser } from '../src/plugins/auth.js';

// --- fakes -----------------------------------------------------------------

function makeEntity(partial: Partial<TournamentEntity> & { id: string; organizerId: string }): TournamentEntity {
  const now = new Date('2026-01-01T00:00:00Z');
  return {
    id: partial.id,
    name: partial.name ?? 'Summer Cup',
    description: partial.description ?? null,
    organizerId: partial.organizerId,
    format: partial.format ?? 'LEAGUE',
    status: partial.status ?? 'DRAFT',
    startDate: partial.startDate ?? new Date('2026-06-01T00:00:00Z'),
    endDate: partial.endDate ?? new Date('2026-06-30T00:00:00Z'),
    registrationOpensAt: partial.registrationOpensAt ?? null,
    registrationClosesAt: partial.registrationClosesAt ?? null,
    minAge: partial.minAge ?? null,
    maxAge: partial.maxAge ?? null,
    maxTeams: partial.maxTeams ?? null,
    location: partial.location ?? null,
    pointsWin: partial.pointsWin ?? 2,
    pointsTie: partial.pointsTie ?? 1,
    pointsNoResult: partial.pointsNoResult ?? 1,
    pointsLoss: partial.pointsLoss ?? 0,
    createdAt: partial.createdAt ?? now,
    updatedAt: partial.updatedAt ?? now,
  } as TournamentEntity;
}

class FakeRepo {
  rows = new Map<string, TournamentEntity>();
  private seq = 0;

  async create(data: Record<string, unknown>) {
    const id = `t_${++this.seq}`;
    const entity = makeEntity({ ...(data as object), id } as never);
    this.rows.set(id, entity);
    return entity;
  }
  async findById(id: string) {
    return this.rows.get(id) ?? null;
  }
  async update(id: string, data: Record<string, unknown>) {
    const updated = { ...this.rows.get(id)!, ...data, updatedAt: new Date() } as TournamentEntity;
    this.rows.set(id, updated);
    return updated;
  }
  async delete(id: string) {
    this.rows.delete(id);
  }
  async list({ where, skip, take }: ListArgs): Promise<[TournamentEntity[], number]> {
    const w = where as Record<string, unknown>;
    const all = [...this.rows.values()].filter((t) => {
      if (typeof w.status === 'string' && t.status !== w.status) return false;
      if (w.status && typeof w.status === 'object' && t.status === (w.status as { not: string }).not) return false;
      if (w.organizerId && t.organizerId !== w.organizerId) return false;
      if (w.format && t.format !== w.format) return false;
      return true;
    });
    return [all.slice(skip, skip + take), all.length];
  }
}

function buildService() {
  const repo = new FakeRepo();
  const prisma = { auditLog: { create: vi.fn(async () => ({})) } } as unknown as PrismaClient;
  const service = new TournamentService({
    repo: repo as unknown as TournamentRepository,
    prisma,
    log: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } as never,
  });
  return { service, repo };
}

const owner: AuthUser = { sub: 'org1', email: 'o1@e.com', roles: ['ORGANIZER'] };
const other: AuthUser = { sub: 'org2', email: 'o2@e.com', roles: ['ORGANIZER'] };
const admin: AuthUser = { sub: 'admin1', email: 'a@e.com', roles: ['PLATFORM_ADMIN'] };
const ctx = { ipAddress: '127.0.0.1', userAgent: 'test' };

function createInput(overrides: Partial<CreateTournamentInput> = {}): CreateTournamentInput {
  return {
    name: 'Summer Cup',
    format: 'LEAGUE',
    startDate: new Date('2026-06-01T00:00:00Z'),
    endDate: new Date('2026-06-30T00:00:00Z'),
    pointsWin: 2,
    pointsTie: 1,
    pointsNoResult: 1,
    pointsLoss: 0,
    ...overrides,
  } as CreateTournamentInput;
}

// --- tests -----------------------------------------------------------------

describe('TournamentService', () => {
  let h: ReturnType<typeof buildService>;
  beforeEach(() => {
    h = buildService();
  });

  it('creates a tournament as DRAFT owned by the actor', async () => {
    const t = await h.service.create(owner, createInput(), ctx);
    expect(t.status).toBe('DRAFT');
    expect(t.organizerId).toBe('org1');
    expect(t.name).toBe('Summer Cup');
    expect(typeof t.startDate).toBe('string'); // ISO-serialized
  });

  it('rejects update by a non-owner, non-admin (403)', async () => {
    const t = await h.service.create(owner, createInput(), ctx);
    await expect(h.service.update(other, t.id, { name: 'Hijacked' }, ctx)).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it('allows a PLATFORM_ADMIN to manage another organizer’s tournament', async () => {
    const t = await h.service.create(owner, createInput(), ctx);
    const updated = await h.service.update(admin, t.id, { description: 'by admin' }, ctx);
    expect(updated.description).toBe('by admin');
  });

  it('deletes a DRAFT tournament but refuses once published (409)', async () => {
    const t = await h.service.create(owner, createInput(), ctx);
    await h.service.transition(owner, t.id, 'publish', ctx);
    await expect(h.service.delete(owner, t.id, ctx)).rejects.toMatchObject({ statusCode: 409 });

    const draft = await h.service.create(owner, createInput(), ctx);
    await expect(h.service.delete(owner, draft.id, ctx)).resolves.toBeUndefined();
    expect(await h.repo.findById(draft.id)).toBeNull();
  });

  it('locks non-safe fields after publish (400) but allows safe ones', async () => {
    const t = await h.service.create(owner, createInput(), ctx);
    await h.service.transition(owner, t.id, 'publish', ctx);
    // Renaming a published tournament is not allowed.
    await expect(h.service.update(owner, t.id, { name: 'Renamed' }, ctx)).rejects.toMatchObject({
      statusCode: 400,
    });
    // Editing description / points is still allowed.
    const updated = await h.service.update(owner, t.id, { description: 'updated', pointsWin: 3 }, ctx);
    expect(updated.description).toBe('updated');
    expect(updated.pointsWin).toBe(3);
  });

  it('walks the full valid status machine', async () => {
    const t = await h.service.create(owner, createInput(), ctx);
    expect((await h.service.transition(owner, t.id, 'publish', ctx)).status).toBe('PUBLISHED');
    expect((await h.service.transition(owner, t.id, 'openRegistration', ctx)).status).toBe('REGISTRATION_OPEN');
    expect((await h.service.transition(owner, t.id, 'closeRegistration', ctx)).status).toBe('REGISTRATION_CLOSED');
    expect((await h.service.transition(owner, t.id, 'start', ctx)).status).toBe('IN_PROGRESS');
    expect((await h.service.transition(owner, t.id, 'complete', ctx)).status).toBe('COMPLETED');
  });

  it('rejects an invalid transition (409)', async () => {
    const t = await h.service.create(owner, createInput(), ctx);
    // Cannot complete straight from DRAFT.
    await expect(h.service.transition(owner, t.id, 'complete', ctx)).rejects.toMatchObject({
      statusCode: 409,
    });
    // A terminal status accepts no further transitions.
    await h.service.transition(owner, t.id, 'cancel', ctx);
    await expect(h.service.transition(owner, t.id, 'publish', ctx)).rejects.toMatchObject({
      statusCode: 409,
    });
  });

  it('excludes DRAFT tournaments from the public list and detail', async () => {
    const draft = await h.service.create(owner, createInput({ name: 'Hidden' }), ctx);
    const pub = await h.service.create(owner, createInput({ name: 'Visible' }), ctx);
    await h.service.transition(owner, pub.id, 'publish', ctx);

    const page = await h.service.list({ page: 1, pageSize: 20 });
    expect(page.total).toBe(1);
    expect(page.items[0].name).toBe('Visible');

    await expect(h.service.getPublic(draft.id)).rejects.toMatchObject({ statusCode: 404 });
    await expect(h.service.getPublic(pub.id)).resolves.toMatchObject({ name: 'Visible' });
  });

  it('lists the caller’s own tournaments including drafts', async () => {
    await h.service.create(owner, createInput({ name: 'Mine A' }), ctx);
    await h.service.create(other, createInput({ name: 'Theirs' }), ctx);
    const mine = await h.service.listMine(owner, { page: 1, pageSize: 20 });
    expect(mine.total).toBe(1);
    expect(mine.items[0].name).toBe('Mine A');
    expect(mine.items[0].status).toBe('DRAFT');
  });
});
