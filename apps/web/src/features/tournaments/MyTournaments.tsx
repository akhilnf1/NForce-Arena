import { Link } from 'react-router-dom';
import { useMyTournaments } from './hooks';

export default function MyTournaments() {
  const { data, isLoading, isError } = useMyTournaments({ page: 1, pageSize: 50 });

  return (
    <section>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h2>My tournaments</h2>
        <Link to="/tournaments/new">
          <button>New tournament</button>
        </Link>
      </div>

      {isLoading && <p>Loading…</p>}
      {isError && <p>Could not load your tournaments.</p>}
      {data && data.items.length === 0 && <p>You haven’t created any tournaments yet.</p>}

      <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: '0.75rem' }}>
        {data?.items.map((t) => (
          <li key={t.id} style={{ border: '1px solid #ddd', borderRadius: 8, padding: '0.75rem 1rem' }}>
            <span style={{ fontWeight: 600 }}>{t.name}</span>{' '}
            <span style={{ fontSize: '0.8rem', color: '#777' }}>[{t.status}]</span>
            <div style={{ fontSize: '0.85rem', color: '#555' }}>
              {t.format} · {new Date(t.startDate).toLocaleDateString()} –{' '}
              {new Date(t.endDate).toLocaleDateString()}
            </div>
            <div style={{ marginTop: '0.4rem', display: 'flex', gap: '0.5rem' }}>
              {/* DRAFT tournaments aren't visible on the public detail page. */}
              {t.status !== 'DRAFT' && <Link to={`/tournaments/${t.id}`}>View</Link>}
              <Link to={`/tournaments/${t.id}/edit`}>Edit</Link>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
