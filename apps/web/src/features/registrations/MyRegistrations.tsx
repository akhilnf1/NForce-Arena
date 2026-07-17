import { Link } from 'react-router-dom';
import { useMyRegistrations, useWithdrawRegistration } from './hooks';

export default function MyRegistrations() {
  const { data, isLoading, isError } = useMyRegistrations({ page: 1, pageSize: 50 });
  const withdraw = useWithdrawRegistration();

  return (
    <section>
      <h2>My registrations</h2>
      {isLoading && <p>Loading…</p>}
      {isError && <p>Could not load your registrations.</p>}
      {data && data.items.length === 0 && <p>You haven’t registered for any tournaments yet.</p>}

      <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: '0.75rem' }}>
        {data?.items.map((r) => (
          <li key={r.id} style={{ border: '1px solid #ddd', borderRadius: 8, padding: '0.75rem 1rem' }}>
            <Link to={`/tournaments/${r.tournamentId}`} style={{ fontWeight: 600 }}>
              View tournament
            </Link>{' '}
            <span style={{ fontSize: '0.8rem', color: '#777' }}>[{r.status}]</span>
            <div style={{ fontSize: '0.85rem', color: '#555' }}>
              Registered {new Date(r.registeredAt).toLocaleDateString()}
            </div>
            {(r.status === 'PENDING' || r.status === 'ACTIVE') && (
              <button
                style={{ marginTop: '0.4rem' }}
                disabled={withdraw.isPending}
                onClick={() => withdraw.mutate(r.id)}
              >
                Withdraw
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
