import { useState } from 'react';
import type { PublicFixture } from '@nforce/shared';
import type { ApiError } from '../../lib/apiClient';
import { useGrounds } from '../grounds/hooks';
import { useMyBookings } from '../bookings/hooks';
import FixtureUmpires from '../umpires/FixtureUmpires';
import FixtureResult from '../results/FixtureResult';
import { useCreateFixture, useDeleteFixture, useTournamentFixtures, useTransitionFixture } from './hooks';
import { ACTION_LABELS, ALLOWED_ACTIONS, STATUS_COLOR } from './transitions';

/**
 * Fixtures panel for a tournament page. Everyone sees the schedule; the organizer
 * (or admin) additionally gets a scheduling form and per-fixture controls.
 */
export default function TournamentFixtures({
  tournamentId,
  canManage,
}: {
  tournamentId: string;
  canManage: boolean;
}) {
  const { data, isLoading, isError } = useTournamentFixtures(tournamentId, { page: 1, pageSize: 100 });

  return (
    <div>
      {canManage && <ScheduleForm tournamentId={tournamentId} />}

      {isLoading && <p>Loading…</p>}
      {isError && <p>Could not load fixtures.</p>}
      {data && data.items.length === 0 && <p>No fixtures scheduled yet.</p>}

      <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: '0.75rem' }}>
        {data?.items.map((f) => <FixtureRow key={f.id} fixture={f} canManage={canManage} />)}
      </ul>
    </div>
  );
}

function ScheduleForm({ tournamentId }: { tournamentId: string }) {
  const create = useCreateFixture();
  const grounds = useGrounds({ page: 1, pageSize: 100 });
  const bookings = useMyBookings({ status: 'CONFIRMED', page: 1, pageSize: 100 });

  const [homeTeamId, setHomeTeamId] = useState('');
  const [awayTeamId, setAwayTeamId] = useState('');
  const [round, setRound] = useState('');
  const [matchNumber, setMatchNumber] = useState('');
  const [groundId, setGroundId] = useState('');
  const [bookingId, setBookingId] = useState('');
  const [scheduledStart, setScheduledStart] = useState('');
  const [scheduledEnd, setScheduledEnd] = useState('');

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!scheduledStart || !scheduledEnd) return;
    create.mutate(
      {
        tournamentId,
        homeTeamId: homeTeamId || undefined,
        awayTeamId: awayTeamId || undefined,
        round: round || undefined,
        matchNumber: matchNumber ? Number(matchNumber) : undefined,
        // A booking supplies its own ground, so only send one of the two.
        groundId: !bookingId && groundId ? groundId : undefined,
        bookingId: bookingId || undefined,
        scheduledStart: new Date(scheduledStart),
        scheduledEnd: new Date(scheduledEnd),
      },
      {
        onSuccess: () => {
          setHomeTeamId('');
          setAwayTeamId('');
          setRound('');
          setMatchNumber('');
          setGroundId('');
          setBookingId('');
          setScheduledStart('');
          setScheduledEnd('');
        },
      },
    );
  };

  return (
    <form onSubmit={onSubmit} style={{ display: 'grid', gap: '0.5rem', maxWidth: 480, margin: '0 0 1.5rem' }}>
      <div style={{ display: 'flex', gap: '0.5rem' }}>
        <label style={{ flex: 1 }}>
          Home team id (optional)
          <input value={homeTeamId} onChange={(e) => setHomeTeamId(e.target.value)} style={{ width: '100%' }} />
        </label>
        <label style={{ flex: 1 }}>
          Away team id (optional)
          <input value={awayTeamId} onChange={(e) => setAwayTeamId(e.target.value)} style={{ width: '100%' }} />
        </label>
      </div>
      <div style={{ display: 'flex', gap: '0.5rem' }}>
        <label style={{ flex: 2 }}>
          Round (optional)
          <input value={round} onChange={(e) => setRound(e.target.value)} style={{ width: '100%' }} placeholder="Group A" />
        </label>
        <label style={{ flex: 1 }}>
          Match #
          <input
            type="number"
            min={1}
            value={matchNumber}
            onChange={(e) => setMatchNumber(e.target.value)}
            style={{ width: '100%' }}
          />
        </label>
      </div>
      <label>
        Confirmed booking (optional — supplies the ground)
        <select value={bookingId} onChange={(e) => setBookingId(e.target.value)} style={{ width: '100%' }}>
          <option value="">None</option>
          {bookings.data?.items.map((b) => (
            <option key={b.id} value={b.id}>
              {b.ground.name} · {new Date(b.startTime).toLocaleString()}
            </option>
          ))}
        </select>
      </label>
      <label>
        Ground (optional — ignored when a booking is chosen)
        <select
          value={groundId}
          onChange={(e) => setGroundId(e.target.value)}
          disabled={!!bookingId}
          style={{ width: '100%' }}
        >
          <option value="">None</option>
          {grounds.data?.items.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </label>
      <div style={{ display: 'flex', gap: '0.5rem' }}>
        <label style={{ flex: 1 }}>
          Start
          <input
            type="datetime-local"
            value={scheduledStart}
            onChange={(e) => setScheduledStart(e.target.value)}
            style={{ width: '100%' }}
          />
        </label>
        <label style={{ flex: 1 }}>
          End
          <input
            type="datetime-local"
            value={scheduledEnd}
            onChange={(e) => setScheduledEnd(e.target.value)}
            style={{ width: '100%' }}
          />
        </label>
      </div>
      <button type="submit" disabled={create.isPending || !scheduledStart || !scheduledEnd}>
        Schedule fixture
      </button>
      {create.isError && (
        <p style={{ color: '#c00' }}>{(create.error as unknown as ApiError)?.message ?? 'Could not schedule fixture.'}</p>
      )}
    </form>
  );
}

function FixtureRow({ fixture, canManage }: { fixture: PublicFixture; canManage: boolean }) {
  const transition = useTransitionFixture();
  const del = useDeleteFixture();
  const actions = ALLOWED_ACTIONS[fixture.status];

  const pairing =
    fixture.homeTeam || fixture.awayTeam
      ? `${fixture.homeTeam?.name ?? 'TBD'} vs ${fixture.awayTeam?.name ?? 'TBD'}`
      : 'Teams TBD';

  return (
    <li style={{ border: '1px solid #ddd', borderRadius: 8, padding: '0.75rem 1rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '1rem' }}>
        <div>
          <span style={{ fontWeight: 600 }}>{pairing}</span>{' '}
          <span style={{ fontSize: '0.8rem', color: STATUS_COLOR[fixture.status] ?? '#555' }}>({fixture.status})</span>
          <div style={{ fontSize: '0.85rem', color: '#555' }}>
            {new Date(fixture.scheduledStart).toLocaleString()} → {new Date(fixture.scheduledEnd).toLocaleString()}
          </div>
          <div style={{ fontSize: '0.8rem', color: '#777' }}>
            {[fixture.round, fixture.matchNumber ? `Match ${fixture.matchNumber}` : null, fixture.ground?.name]
              .filter(Boolean)
              .join(' · ')}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#999' }}>id: {fixture.id}</div>
        </div>
        {canManage && (
          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            {actions.map((a) => (
              <button
                key={a}
                disabled={transition.isPending}
                onClick={() => transition.mutate({ id: fixture.id, action: a })}
                style={{ whiteSpace: 'nowrap' }}
              >
                {ACTION_LABELS[a]}
              </button>
            ))}
            <button disabled={del.isPending} onClick={() => del.mutate(fixture.id)} style={{ whiteSpace: 'nowrap' }}>
              Delete
            </button>
          </div>
        )}
      </div>
      {(transition.isError || del.isError) && (
        <p style={{ color: '#c00', margin: '0.5rem 0 0' }}>
          {((transition.error ?? del.error) as unknown as ApiError)?.message ?? 'Action failed.'}
        </p>
      )}
      <FixtureResult fixture={fixture} canManage={canManage} />
      {canManage && <FixtureUmpires fixtureId={fixture.id} />}
    </li>
  );
}
