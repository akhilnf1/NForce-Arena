import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { ApiError } from '../../lib/apiClient';
import { useAuth } from '../auth/AuthContext';
import { useInviteToRoster, useRemoveFromRoster, useTeam } from './hooks';

export default function TeamDetail() {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const { data, isLoading, isError } = useTeam(id);
  const invite = useInviteToRoster();
  const remove = useRemoveFromRoster();

  const [playerId, setPlayerId] = useState('');
  const [jersey, setJersey] = useState('');

  if (isLoading) return <p>Loading…</p>;
  if (isError || !data) return <p>Could not load this team.</p>;

  const team = data.team;
  const canManage =
    !!user && (user.id === team.managerId || user.roles.includes('PLATFORM_ADMIN'));

  const onInvite = (e: React.FormEvent) => {
    e.preventDefault();
    const pid = playerId.trim();
    if (!pid) return;
    const jerseyNumber = jersey.trim() === '' ? undefined : Number(jersey);
    invite.mutate(
      { teamId: team.id, input: { playerId: pid, ...(jerseyNumber !== undefined ? { jerseyNumber } : {}) } },
      {
        onSuccess: () => {
          setPlayerId('');
          setJersey('');
        },
      },
    );
  };

  return (
    <section>
      <p>
        <Link to="/teams/mine">← My teams</Link>
      </p>
      <h2>{team.name}</h2>
      <p style={{ fontSize: '0.85rem', color: '#555' }}>
        Manager: {team.manager.firstName} {team.manager.lastName}
        {team.tournamentId ? ' · linked to a tournament' : ''}
      </p>

      <h3>Roster</h3>
      {team.roster.length === 0 && <p>No players on the roster yet.</p>}
      {team.roster.length > 0 && (
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead>
            <tr style={{ textAlign: 'left', borderBottom: '1px solid #ccc' }}>
              <th style={{ padding: '0.4rem' }}>Player</th>
              <th style={{ padding: '0.4rem' }}>#</th>
              <th style={{ padding: '0.4rem' }}>Status</th>
              {canManage && <th style={{ padding: '0.4rem' }}>Actions</th>}
            </tr>
          </thead>
          <tbody>
            {team.roster.map((r) => (
              <tr key={r.id} style={{ borderBottom: '1px solid #eee' }}>
                <td style={{ padding: '0.4rem' }}>
                  {r.player.firstName} {r.player.lastName}
                  <div style={{ fontSize: '0.8rem', color: '#777' }}>{r.player.email}</div>
                </td>
                <td style={{ padding: '0.4rem' }}>{r.jerseyNumber ?? '—'}</td>
                <td style={{ padding: '0.4rem' }}>{r.status}</td>
                {canManage && (
                  <td style={{ padding: '0.4rem' }}>
                    {(r.status === 'INVITED' || r.status === 'ACTIVE') && (
                      <button
                        disabled={remove.isPending}
                        onClick={() => remove.mutate({ teamId: team.id, rosterId: r.id })}
                      >
                        Remove
                      </button>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {canManage && (
        <>
          <h3 style={{ marginTop: '1.5rem' }}>Invite a player</h3>
          <form onSubmit={onInvite} style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            <input
              value={playerId}
              onChange={(e) => setPlayerId(e.target.value)}
              placeholder="Player ID (UUID)"
              style={{ flex: 1, padding: '0.4rem' }}
            />
            <input
              value={jersey}
              onChange={(e) => setJersey(e.target.value)}
              placeholder="Jersey #"
              type="number"
              min={0}
              max={999}
              style={{ width: 90, padding: '0.4rem' }}
            />
            <button type="submit" disabled={invite.isPending || !playerId.trim()}>
              Invite
            </button>
          </form>
          {invite.isError && (
            <p style={{ color: '#c00' }}>
              {(invite.error as unknown as ApiError)?.message ?? 'Could not send the invitation.'}
            </p>
          )}
        </>
      )}
    </section>
  );
}
