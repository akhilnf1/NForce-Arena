import { describe, it, expect, vi } from 'vitest';
import type { Notification, Prisma } from '@prisma/client';
import { NotificationFeedService } from '../src/modules/notifications/notifications.feed.service.js';
import type { ListArgs, NotificationRepository } from '../src/modules/notifications/notifications.repository.js';
import type { AuthUser } from '../src/plugins/auth.js';

// --- fake repository -------------------------------------------------------

class FakeRepo {
  rows = new Map<string, Notification>();
  private seq = 0;

  seed(userId: string, status: 'UNREAD' | 'READ' = 'UNREAD'): Notification {
    const id = `ntf_${++this.seq}`;
    const row = {
      id,
      userId,
      type: 'test.event',
      title: 'Title',
      body: 'Body',
      channel: 'IN_APP',
      status,
      relatedType: null,
      relatedId: null,
      readAt: null,
      createdAt: new Date(`2026-05-0${this.seq}T00:00:00Z`),
    } as unknown as Notification;
    this.rows.set(id, row);
    return row;
  }

  async list({ where, skip, take }: ListArgs): Promise<[Notification[], number]> {
    const w = where as { userId?: string; status?: string };
    const all = [...this.rows.values()]
      .filter((r) => (!w.userId || r.userId === w.userId) && (!w.status || r.status === w.status))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return [all.slice(skip, skip + take), all.length];
  }

  async countUnread(userId: string) {
    return [...this.rows.values()].filter((r) => r.userId === userId && r.status === 'UNREAD').length;
  }

  async findByIdForUser(id: string, userId: string) {
    const r = this.rows.get(id);
    return r && r.userId === userId ? r : null;
  }

  async markRead(id: string, readAt: Date) {
    const next = { ...this.rows.get(id)!, status: 'READ', readAt } as Notification;
    this.rows.set(id, next);
    return next;
  }

  async markAllRead(userId: string, readAt: Date): Promise<Prisma.BatchPayload> {
    let count = 0;
    for (const r of this.rows.values()) {
      if (r.userId === userId && r.status === 'UNREAD') {
        this.rows.set(r.id, { ...r, status: 'READ', readAt } as Notification);
        count++;
      }
    }
    return { count };
  }
}

function buildService() {
  const repo = new FakeRepo();
  const service = new NotificationFeedService({
    repo: repo as unknown as NotificationRepository,
    log: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } as never,
    now: () => new Date('2026-05-10T00:00:00Z'),
  });
  return { service, repo };
}

const alice: AuthUser = { sub: 'alice', email: 'a@e.com', roles: ['PLAYER'] };
const bob: AuthUser = { sub: 'bob', email: 'b@e.com', roles: ['PLAYER'] };

// --- tests -----------------------------------------------------------------

describe('NotificationFeedService', () => {
  it('lists only the caller’s own notifications, newest first', async () => {
    const h = buildService();
    h.repo.seed('alice');
    h.repo.seed('alice');
    h.repo.seed('bob');
    const page = await h.service.list(alice, { page: 1, pageSize: 20 });
    expect(page.total).toBe(2);
    expect(page.items.every((n) => n.id)).toBe(true);
    // newest first (ntf_2 created after ntf_1)
    expect(new Date(page.items[0].createdAt).getTime()).toBeGreaterThan(
      new Date(page.items[1].createdAt).getTime(),
    );
  });

  it('filters by status', async () => {
    const h = buildService();
    h.repo.seed('alice', 'UNREAD');
    h.repo.seed('alice', 'READ');
    const unread = await h.service.list(alice, { status: 'UNREAD', page: 1, pageSize: 20 });
    expect(unread.total).toBe(1);
    expect(unread.items[0].status).toBe('UNREAD');
  });

  it('counts unread notifications for the caller', async () => {
    const h = buildService();
    h.repo.seed('alice', 'UNREAD');
    h.repo.seed('alice', 'UNREAD');
    h.repo.seed('alice', 'READ');
    h.repo.seed('bob', 'UNREAD');
    expect(await h.service.unreadCount(alice)).toEqual({ count: 2 });
  });

  it('marks a single notification read (and sets readAt)', async () => {
    const h = buildService();
    const n = h.repo.seed('alice', 'UNREAD');
    const updated = await h.service.markRead(alice, n.id);
    expect(updated.status).toBe('READ');
    expect(updated.readAt).toBe('2026-05-10T00:00:00.000Z');
  });

  it('mark-read is idempotent on an already-read notification', async () => {
    const h = buildService();
    const n = h.repo.seed('alice', 'READ');
    const updated = await h.service.markRead(alice, n.id);
    expect(updated.status).toBe('READ');
  });

  it('cannot mark another user’s notification read (404, no existence leak)', async () => {
    const h = buildService();
    const n = h.repo.seed('bob', 'UNREAD');
    await expect(h.service.markRead(alice, n.id)).rejects.toMatchObject({ statusCode: 404 });
    // bob's notification is untouched
    expect(h.repo.rows.get(n.id)?.status).toBe('UNREAD');
  });

  it('marks all the caller’s unread notifications read and reports the count', async () => {
    const h = buildService();
    h.repo.seed('alice', 'UNREAD');
    h.repo.seed('alice', 'UNREAD');
    h.repo.seed('alice', 'READ');
    h.repo.seed('bob', 'UNREAD');
    const res = await h.service.markAllRead(alice);
    expect(res).toEqual({ updated: 2 });
    expect(await h.service.unreadCount(alice)).toEqual({ count: 0 });
    // bob is unaffected
    expect(await h.service.unreadCount(bob)).toEqual({ count: 1 });
  });
});
