import { Link } from 'react-router-dom';
import { useMyFixtures } from './hooks';
import { STATUS_COLOR } from './transitions';

/** Organizer overview: every fixture across the tournaments they run. */
export default function MyFixtures() {
  const { data, isLoading, isError } = useMyFixtures({ page: 1, pageSize: 100 });

  return (
    <section>
      <h2>My fixtures</h2>
      <p style={{ color: '#555' }}>
        Schedule and manage fixtures from each tournament’s page. This is a read-only overview across all of them.
      </p>

      {isLoading && <p>Loading…</p>}
      {isError && <p>Could not load your fixtures.</p>}
      {data && data.items.length === 0 && <p>You haven’t scheduled any fixtures yet.</p>}

      <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: '0.75rem' }}>
        {data?.items.map((f) => (
          <li key={f.id} style={{ border: '1px solid #ddd', borderRadius: 8, padding: '0.75rem 1rem' }}>
            <div style={{ fontWeight: 600 }}>
              {f.homeTeam?.name ?? 'TBD'} vs {f.awayTeam?.name ?? 'TBD'}{' '}
              <span style={{ fontSize: '0.8rem', color: STATUS_COLOR[f.status] ?? '#555' }}>({f.status})</span>
            </div>
            <div style={{ fontSize: '0.85rem', color: '#555' }}>
              {new Date(f.scheduledStart).toLocaleString()} → {new Date(f.scheduledEnd).toLocaleString()}
            </div>
            <div style={{ fontSize: '0.8rem', color: '#777' }}>
              {[f.round, f.matchNumber ? `Match ${f.matchNumber}` : null, f.ground?.name].filter(Boolean).join(' · ')}
            </div>
            <Link to={`/tournaments/${f.tournamentId}`} style={{ fontSize: '0.85rem' }}>
              Open tournament →
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
