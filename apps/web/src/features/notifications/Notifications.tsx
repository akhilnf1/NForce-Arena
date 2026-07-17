import { useState } from 'react';
import type { ListNotificationsQuery, PublicNotification } from '@nforce/shared';
import { useMarkAllRead, useMarkRead, useNotifications } from './hooks';

/** The caller's notification feed: filter, mark one read, or mark all read. */
export default function Notifications() {
  const [filter, setFilter] = useState<ListNotificationsQuery['status'] | undefined>(undefined);
  const { data, isLoading, isError } = useNotifications({ status: filter, page: 1, pageSize: 100 });
  const markAll = useMarkAllRead();

  return (
    <section>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '1rem' }}>
        <h2 style={{ marginBottom: 0 }}>Notifications</h2>
        <button disabled={markAll.isPending} onClick={() => markAll.mutate()}>
          Mark all read
        </button>
      </div>

      <div style={{ display: 'flex', gap: '0.5rem', margin: '0.75rem 0' }}>
        {(['all', 'UNREAD', 'READ'] as const).map((f) => {
          const value = f === 'all' ? undefined : f;
          const active = filter === value;
          return (
            <button
              key={f}
              onClick={() => setFilter(value)}
              style={{ fontWeight: active ? 700 : 400, textDecoration: active ? 'underline' : 'none' }}
            >
              {f === 'all' ? 'All' : f === 'UNREAD' ? 'Unread' : 'Read'}
            </button>
          );
        })}
      </div>

      {isLoading && <p>Loading…</p>}
      {isError && <p>Could not load notifications.</p>}
      {data && data.items.length === 0 && <p>Nothing here.</p>}

      <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: '0.5rem' }}>
        {data?.items.map((n) => <NotificationRow key={n.id} notification={n} />)}
      </ul>
    </section>
  );
}

function NotificationRow({ notification: n }: { notification: PublicNotification }) {
  const markRead = useMarkRead();
  const unread = n.status === 'UNREAD';

  return (
    <li
      style={{
        border: '1px solid #ddd',
        borderLeft: `4px solid ${unread ? '#357' : '#ddd'}`,
        borderRadius: 8,
        padding: '0.6rem 0.9rem',
        background: unread ? '#f6f9ff' : '#fff',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '1rem' }}>
        <div>
          <span style={{ fontWeight: 600 }}>{n.title}</span>
          <div style={{ fontSize: '0.88rem', color: '#444' }}>{n.body}</div>
          <div style={{ fontSize: '0.75rem', color: '#999' }}>{new Date(n.createdAt).toLocaleString()}</div>
        </div>
        {unread && (
          <button disabled={markRead.isPending} onClick={() => markRead.mutate(n.id)} style={{ whiteSpace: 'nowrap' }}>
            Mark read
          </button>
        )}
      </div>
    </li>
  );
}
