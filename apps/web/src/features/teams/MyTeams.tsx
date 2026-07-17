import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { ApiError } from '../../lib/apiClient';
import { useCreateTeam, useMyTeams } from './hooks';

export default function MyTeams() {
  const { data, isLoading, isError } = useMyTeams({ page: 1, pageSize: 50 });
  const create = useCreateTeam();
  const [name, setName] = useState('');

  const onCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    create.mutate({ name: trimmed }, { onSuccess: () => setName('') });
  };

  return (
    <section>
      <h2>My teams</h2>

      <form onSubmit={onCreate} style={{ display: 'flex', gap: '0.5rem', margin: '1rem 0' }}>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="New team name"
          maxLength={120}
          style={{ flex: 1, padding: '0.4rem' }}
        />
        <button type="submit" disabled={create.isPending || !name.trim()}>
          Create team
        </button>
      </form>
      {create.isError && (
        <p style={{ color: '#c00' }}>
          {(create.error as unknown as ApiError)?.message ?? 'Could not create team.'}
        </p>
      )}

      {isLoading && <p>Loading…</p>}
      {isError && <p>Could not load your teams.</p>}
      {data && data.items.length === 0 && <p>You haven’t created any teams yet.</p>}

      <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: '0.75rem' }}>
        {data?.items.map((t) => {
          const active = t.roster.filter((r) => r.status === 'ACTIVE').length;
          const pending = t.roster.filter((r) => r.status === 'INVITED').length;
          return (
            <li key={t.id} style={{ border: '1px solid #ddd', borderRadius: 8, padding: '0.75rem 1rem' }}>
              <Link to={`/teams/${t.id}`} style={{ fontWeight: 600 }}>
                {t.name}
              </Link>
              <div style={{ fontSize: '0.85rem', color: '#555' }}>
                {active} active · {pending} invited
                {t.tournamentId ? ' · linked to a tournament' : ''}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
