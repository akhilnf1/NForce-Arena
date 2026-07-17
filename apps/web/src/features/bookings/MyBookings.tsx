import { useState } from 'react';
import type { PublicBooking } from '@nforce/shared';
import type { ApiError } from '../../lib/apiClient';
import { useGrounds } from '../grounds/hooks';
import { useMyTournaments } from '../tournaments/hooks';
import { useCancelBooking, useCreateBooking, useMyBookings } from './hooks';

const STATUS_COLOR: Record<string, string> = {
  REQUESTED: '#a60',
  CONFIRMED: '#080',
  REJECTED: '#c00',
  CANCELLED: '#777',
};

/** Organizer view: request ground slots and track their status. */
export default function MyBookings() {
  const { data, isLoading, isError } = useMyBookings({ page: 1, pageSize: 50 });
  const grounds = useGrounds({ page: 1, pageSize: 100 });
  const tournaments = useMyTournaments({ page: 1, pageSize: 100 });
  const create = useCreateBooking();

  const [groundId, setGroundId] = useState('');
  const [tournamentId, setTournamentId] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');

  const onCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!groundId || !startTime || !endTime) return;
    create.mutate(
      {
        groundId,
        tournamentId: tournamentId || undefined,
        startTime: new Date(startTime),
        endTime: new Date(endTime),
      },
      {
        onSuccess: () => {
          setStartTime('');
          setEndTime('');
        },
      },
    );
  };

  return (
    <section>
      <h2>My bookings</h2>

      <form onSubmit={onCreate} style={{ display: 'grid', gap: '0.5rem', maxWidth: 480, margin: '1rem 0' }}>
        <label>
          Ground
          <select value={groundId} onChange={(e) => setGroundId(e.target.value)} style={{ width: '100%' }}>
            <option value="">Select a ground…</option>
            {grounds.data?.items.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Tournament (optional)
          <select value={tournamentId} onChange={(e) => setTournamentId(e.target.value)} style={{ width: '100%' }}>
            <option value="">None</option>
            {tournaments.data?.items.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Start
          <input type="datetime-local" value={startTime} onChange={(e) => setStartTime(e.target.value)} style={{ width: '100%' }} />
        </label>
        <label>
          End
          <input type="datetime-local" value={endTime} onChange={(e) => setEndTime(e.target.value)} style={{ width: '100%' }} />
        </label>
        <button type="submit" disabled={create.isPending || !groundId || !startTime || !endTime}>
          Request booking
        </button>
      </form>
      {create.isError && (
        <p style={{ color: '#c00' }}>{(create.error as unknown as ApiError)?.message ?? 'Could not request booking.'}</p>
      )}

      {isLoading && <p>Loading…</p>}
      {isError && <p>Could not load your bookings.</p>}
      {data && data.items.length === 0 && <p>You haven’t requested any bookings yet.</p>}

      <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: '0.75rem' }}>
        {data?.items.map((b) => <BookingRow key={b.id} booking={b} />)}
      </ul>
    </section>
  );
}

function BookingRow({ booking }: { booking: PublicBooking }) {
  const cancel = useCancelBooking();
  const canCancel = booking.status === 'REQUESTED' || booking.status === 'CONFIRMED';

  return (
    <li style={{ border: '1px solid #ddd', borderRadius: 8, padding: '0.75rem 1rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '1rem' }}>
        <div>
          <span style={{ fontWeight: 600 }}>{booking.ground.name}</span>{' '}
          <span style={{ fontSize: '0.8rem', color: STATUS_COLOR[booking.status] ?? '#555' }}>({booking.status})</span>
          <div style={{ fontSize: '0.85rem', color: '#555' }}>
            {new Date(booking.startTime).toLocaleString()} → {new Date(booking.endTime).toLocaleString()}
          </div>
        </div>
        {canCancel && (
          <button disabled={cancel.isPending} onClick={() => cancel.mutate(booking.id)} style={{ whiteSpace: 'nowrap' }}>
            Cancel
          </button>
        )}
      </div>
      {cancel.isError && (
        <p style={{ color: '#c00', margin: '0.5rem 0 0' }}>
          {(cancel.error as unknown as ApiError)?.message ?? 'Could not cancel.'}
        </p>
      )}
    </li>
  );
}
