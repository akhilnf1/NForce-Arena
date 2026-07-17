import { useState } from 'react';
import { UMPIRE_ROLES } from '@nforce/shared';
import type { ApiError } from '../../lib/apiClient';
import {
  useAcceptAssignment,
  useAssignUmpire,
  useDeclineAssignment,
  useFixtureAssignments,
} from './hooks';

const STATUS_COLOR: Record<string, string> = {
  APPLIED: '#a60',
  ACCEPTED: '#080',
  DECLINED: '#c00',
  WITHDRAWN: '#777',
};

/**
 * Organizer sub-panel (per fixture): the umpire queue with accept/decline plus a
 * direct-assignment form. Rendered inside a fixture row when the caller manages it.
 */
export default function FixtureUmpires({ fixtureId }: { fixtureId: string }) {
  const { data, isLoading, isError } = useFixtureAssignments(fixtureId, { page: 1, pageSize: 50 });
  const accept = useAcceptAssignment();
  const decline = useDeclineAssignment();
  const assign = useAssignUmpire();

  const [umpireId, setUmpireId] = useState('');
  const [role, setRole] = useState<(typeof UMPIRE_ROLES)[number]>('MAIN');

  const onAssign = (e: React.FormEvent) => {
    e.preventDefault();
    if (!umpireId) return;
    assign.mutate({ fixtureId, umpireId, role }, { onSuccess: () => setUmpireId('') });
  };

  return (
    <div style={{ marginTop: '0.75rem', borderTop: '1px dashed #eee', paddingTop: '0.5rem' }}>
      <strong style={{ fontSize: '0.85rem' }}>Umpires</strong>

      {isLoading && <p style={{ fontSize: '0.85rem' }}>Loading…</p>}
      {isError && <p style={{ fontSize: '0.85rem', color: '#c00' }}>Could not load umpires.</p>}
      {data && data.items.length === 0 && <p style={{ fontSize: '0.85rem', color: '#777' }}>No umpires yet.</p>}

      <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: '0.35rem', margin: '0.4rem 0' }}>
        {data?.items.map((a) => (
          <li
            key={a.id}
            style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.75rem', fontSize: '0.85rem' }}
          >
            <span>
              {a.role} — {a.umpire.firstName} {a.umpire.lastName}{' '}
              <span style={{ color: STATUS_COLOR[a.status] ?? '#555' }}>({a.status})</span>
            </span>
            {a.status === 'APPLIED' && (
              <span style={{ display: 'flex', gap: '0.35rem' }}>
                <button disabled={accept.isPending} onClick={() => accept.mutate(a.id)}>
                  Accept
                </button>
                <button disabled={decline.isPending} onClick={() => decline.mutate(a.id)}>
                  Decline
                </button>
              </span>
            )}
          </li>
        ))}
      </ul>

      <form onSubmit={onAssign} style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <input
          value={umpireId}
          onChange={(e) => setUmpireId(e.target.value)}
          placeholder="Umpire user id"
          style={{ flex: 1, minWidth: 160 }}
        />
        <select value={role} onChange={(e) => setRole(e.target.value as (typeof UMPIRE_ROLES)[number])}>
          {UMPIRE_ROLES.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
        <button type="submit" disabled={assign.isPending || !umpireId}>
          Assign
        </button>
      </form>
      {(accept.isError || decline.isError || assign.isError) && (
        <p style={{ color: '#c00', fontSize: '0.8rem', margin: '0.4rem 0 0' }}>
          {((accept.error ?? decline.error ?? assign.error) as unknown as ApiError)?.message ?? 'Action failed.'}
        </p>
      )}
    </div>
  );
}
