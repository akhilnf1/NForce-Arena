import type { PublicBooking } from '@nforce/shared';
import type { ApiError } from '../../lib/apiClient';
import { useConfirmBooking, useIncomingBookings, useRejectBooking } from './hooks';

const STATUS_COLOR: Record<string, string> = {
  REQUESTED: '#a60',
  CONFIRMED: '#080',
  REJECTED: '#c00',
  CANCELLED: '#777',
};

/** Ground-owner view: review incoming booking requests across their grounds. */
export default function IncomingBookings() {
  const { data, isLoading, isError } = useIncomingBookings({ page: 1, pageSize: 50 });

  return (
    <section>
      <h2>Incoming bookings</h2>
      {isLoading && <p>Loading…</p>}
      {isError && <p>Could not load incoming bookings.</p>}
      {data && data.items.length === 0 && <p>No booking requests for your grounds yet.</p>}

      <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: '0.75rem' }}>
        {data?.items.map((b) => <IncomingRow key={b.id} booking={b} />)}
      </ul>
    </section>
  );
}

function IncomingRow({ booking }: { booking: PublicBooking }) {
  const confirm = useConfirmBooking();
  const reject = useRejectBooking();
  const isPending = booking.status === 'REQUESTED';

  return (
    <li style={{ border: '1px solid #ddd', borderRadius: 8, padding: '0.75rem 1rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '1rem' }}>
        <div>
          <span style={{ fontWeight: 600 }}>{booking.ground.name}</span>{' '}
          <span style={{ fontSize: '0.8rem', color: STATUS_COLOR[booking.status] ?? '#555' }}>({booking.status})</span>
          <div style={{ fontSize: '0.85rem', color: '#555' }}>
            {new Date(booking.startTime).toLocaleString()} → {new Date(booking.endTime).toLocaleString()}
          </div>
          <div style={{ fontSize: '0.8rem', color: '#777' }}>
            Requested by {booking.requestedBy.firstName} {booking.requestedBy.lastName}
          </div>
        </div>
        {isPending && (
          <div style={{ display: 'flex', gap: '0.5rem', whiteSpace: 'nowrap' }}>
            <button disabled={confirm.isPending} onClick={() => confirm.mutate(booking.id)}>
              Confirm
            </button>
            <button disabled={reject.isPending} onClick={() => reject.mutate(booking.id)}>
              Reject
            </button>
          </div>
        )}
      </div>
      {(confirm.isError || reject.isError) && (
        <p style={{ color: '#c00', margin: '0.5rem 0 0' }}>
          {((confirm.error ?? reject.error) as unknown as ApiError)?.message ?? 'Action failed.'}
        </p>
      )}
    </li>
  );
}
