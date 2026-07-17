import { useApproveRegistration, useRejectRegistration, useTournamentRegistrations } from './hooks';

/** Organizer/admin review panel: list registrations and approve/reject pending ones. */
export default function TournamentRegistrations({ tournamentId }: { tournamentId: string }) {
  const { data, isLoading, isError } = useTournamentRegistrations(tournamentId, true);
  const approve = useApproveRegistration();
  const reject = useRejectRegistration();

  if (isLoading) return <p>Loading registrations…</p>;
  if (isError) return <p>Could not load registrations.</p>;
  if (!data || data.items.length === 0) return <p>No registrations yet.</p>;

  const busy = approve.isPending || reject.isPending;

  return (
    <table style={{ borderCollapse: 'collapse', width: '100%' }}>
      <thead>
        <tr style={{ textAlign: 'left', borderBottom: '1px solid #ccc' }}>
          <th style={{ padding: '0.4rem' }}>Player</th>
          <th style={{ padding: '0.4rem' }}>Status</th>
          <th style={{ padding: '0.4rem' }}>Actions</th>
        </tr>
      </thead>
      <tbody>
        {data.items.map((r) => (
          <tr key={r.id} style={{ borderBottom: '1px solid #eee' }}>
            <td style={{ padding: '0.4rem' }}>
              {r.player.firstName} {r.player.lastName}
              <div style={{ fontSize: '0.8rem', color: '#777' }}>{r.player.email}</div>
            </td>
            <td style={{ padding: '0.4rem' }}>{r.status}</td>
            <td style={{ padding: '0.4rem', display: 'flex', gap: '0.5rem' }}>
              {r.status === 'PENDING' ? (
                <>
                  <button disabled={busy} onClick={() => approve.mutate(r.id)}>
                    Approve
                  </button>
                  <button disabled={busy} onClick={() => reject.mutate(r.id)}>
                    Reject
                  </button>
                </>
              ) : (
                <span style={{ color: '#999' }}>—</span>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
