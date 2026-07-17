import { describe, it, expect, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { GroundService } from '../src/modules/grounds/grounds.service.js';
import type { GroundRepository, GroundWithOwner } from '../src/modules/grounds/grounds.repository.js';
import type { AuthUser } from '../src/plugins/auth.js';

// --- fakes -----------------------------------------------------------------

const OWNER = { id: 'own1', firstName: 'Olive', lastName: 'Owner', email: 'o@e.com' };

class FakeRepo {
  grounds = new Map<string, GroundWithOwner>();
  private seq = 0;

  async create(data: {
    ownerId: string;
    name: string;
    address: string | null;
    capacity: number | null;
    pitchType: string | null;
    status: string;
  }) {
    const id = `grd_${++this.seq}`;
    const now = new Date('2026-03-01T00:00:00Z');
    const row = {
      id,
      ownerId: data.ownerId,
      name: data.name,
      address: data.address,
      capacity: data.capacity,
      pitchType: data.pitchType,
      status: data.status,
      createdAt: now,
      updatedAt: now,
      owner: { ...OWNER, id: data.ownerId },
    } as unknown as GroundWithOwner;
    this.grounds.set(id, row);
    return row;
  }

  async findById(id: string) {
    return this.grounds.get(id) ?? null;
  }

  async update(id: string, data: Record<string, unknown>) {
    const next = { ...this.grounds.get(id)!, ...data, updatedAt: new Date() } as GroundWithOwner;
    this.grounds.set(id, next);
    return next;
  }

  async delete(id: string) {
    this.grounds.delete(id);
  }

  async list({ where, skip, take }: { where: Record<string, unknown>; skip: number; take: number }) {
    const all = [...this.grounds.values()].filter((g) => {
      if (where.ownerId && g.ownerId !== where.ownerId) return false;
      if (where.status && g.status !== where.status) return false;
      return true;
    });
    return [all.slice(skip, skip + take), all.length] as [GroundWithOwner[], number];
  }
}

function buildService() {
  const repo = new FakeRepo();
  const prisma = { auditLog: { create: vi.fn(async () => ({})) } } as unknown as PrismaClient;
  const service = new GroundService({
    repo: repo as unknown as GroundRepository,
    prisma,
    log: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } as never,
  });
  return { service, repo };
}

const owner: AuthUser = { sub: 'own1', email: 'o@e.com', roles: ['GROUND_OWNER'] };
const otherOwner: AuthUser = { sub: 'own2', email: 'o2@e.com', roles: ['GROUND_OWNER'] };
const admin: AuthUser = { sub: 'admin1', email: 'a@e.com', roles: ['PLATFORM_ADMIN'] };
const ctx = { ipAddress: '127.0.0.1', userAgent: 'test' };

// --- tests -----------------------------------------------------------------

describe('GroundService', () => {
  it('creates an ACTIVE ground owned by the caller', async () => {
    const { service } = buildService();
    const g = await service.create(owner, { name: 'Oval', capacity: 5000, pitchType: 'Turf' }, ctx);
    expect(g.name).toBe('Oval');
    expect(g.ownerId).toBe('own1');
    expect(g.status).toBe('ACTIVE');
    expect(g.capacity).toBe(5000);
  });

  it('lets the owner update fields and clear nullable ones', async () => {
    const { service } = buildService();
    const g = await service.create(owner, { name: 'Oval', address: '1 St' }, ctx);
    const updated = await service.update(owner, g.id, { name: 'The Oval', address: null }, ctx);
    expect(updated.name).toBe('The Oval');
    expect(updated.address).toBeNull();
  });

  it('lets the owner deactivate a ground (status INACTIVE)', async () => {
    const { service } = buildService();
    const g = await service.create(owner, { name: 'Oval' }, ctx);
    const updated = await service.update(owner, g.id, { status: 'INACTIVE' }, ctx);
    expect(updated.status).toBe('INACTIVE');
  });

  it('blocks a non-owner from updating (403)', async () => {
    const { service } = buildService();
    const g = await service.create(owner, { name: 'Oval' }, ctx);
    await expect(service.update(otherOwner, g.id, { name: 'X' }, ctx)).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it('blocks a non-owner from deleting (403), but the owner can', async () => {
    const { service } = buildService();
    const g = await service.create(owner, { name: 'Oval' }, ctx);
    await expect(service.delete(otherOwner, g.id, ctx)).rejects.toMatchObject({ statusCode: 403 });
    await service.delete(owner, g.id, ctx);
    await expect(service.getById(g.id)).rejects.toMatchObject({ statusCode: 404 });
  });

  it('lets a PLATFORM_ADMIN manage another owner’s ground', async () => {
    const { service } = buildService();
    const g = await service.create(owner, { name: 'Oval' }, ctx);
    const updated = await service.update(admin, g.id, { name: 'Admin Renamed' }, ctx);
    expect(updated.name).toBe('Admin Renamed');
  });

  it('lists only the caller’s own grounds (all statuses)', async () => {
    const { service } = buildService();
    await service.create(owner, { name: 'A' }, ctx);
    const b = await service.create(owner, { name: 'B' }, ctx);
    await service.update(owner, b.id, { status: 'INACTIVE' }, ctx);
    await service.create(otherOwner, { name: 'C' }, ctx);
    const mine = await service.listMine(owner, { page: 1, pageSize: 20 });
    expect(mine.total).toBe(2);
    expect(mine.items.map((g) => g.name).sort()).toEqual(['A', 'B']);
  });

  it('public browse returns only ACTIVE grounds', async () => {
    const { service } = buildService();
    await service.create(owner, { name: 'A' }, ctx);
    const b = await service.create(owner, { name: 'B' }, ctx);
    await service.update(owner, b.id, { status: 'INACTIVE' }, ctx);
    const list = await service.list({ page: 1, pageSize: 20 });
    expect(list.total).toBe(1);
    expect(list.items[0].name).toBe('A');
  });

  it('public detail hides INACTIVE grounds (404) but owner detail sees them', async () => {
    const { service } = buildService();
    const g = await service.create(owner, { name: 'Oval' }, ctx);
    await service.update(owner, g.id, { status: 'INACTIVE' }, ctx);
    await expect(service.getPublic(g.id)).rejects.toMatchObject({ statusCode: 404 });
    expect((await service.getOwn(owner, g.id)).id).toBe(g.id);
  });

  it('owner detail is blocked for a non-owner (403)', async () => {
    const { service } = buildService();
    const g = await service.create(owner, { name: 'Oval' }, ctx);
    await expect(service.getOwn(otherOwner, g.id)).rejects.toMatchObject({ statusCode: 403 });
  });
});
