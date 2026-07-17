import { Link } from 'react-router-dom';
import { useAcceptInvite, useDeclineInvite, useMyRoster } from './hooks';

export default function MyInvitations() {
  const { data, isLoading, isError } = useMyRoster({ page: 1, pageSize: 50 });
  const accept = useAcceptInvite();
  const decline = useDeclineInvite();
  const busy = accept.isPending || decline.isPending;

  return (
    <section>
      <h2>My team invitations</h2>
      {isLoading && <p>Loading…</p>}
      {isError && <p>Could not load your invitations.</p>}
      {data && data.items.length === 0 && <p>You have no team invitations or memberships yet.</p>}

      <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: '0.75rem' }}>
        {data?.items.map((r) => (
          <li key={r.id} style={{ border: '1px solid #ddd', borderRadius: 8, padding: '0.75rem 1rem' }}>
            {r.team ? (
              <Link to={`/teams/${r.team.id}`} style={{ fontWeight: 600 }}>
                {r.team.name}
              </Link>
            ) : (
              <span style={{ fontWeight: 600 }}>Team</span>
            )}{' '}
            <span style={{ fontSize: '0.8rem', color: '#777' }}>[{r.status}]</span>
            {r.status === 'INVITED' && (
              <div style={{ marginTop: '0.4rem', display: 'flex', gap: '0.5rem' }}>
                <button disabled={busy} onClick={() => accept.mutate(r.id)}>
                  Accept
                </button>
                <button disabled={busy} onClick={() => decline.mutate(r.id)}>
                  Decline
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
