import { useState } from 'react';
import { UMPIRE_ROLES, type PublicUmpireAssignment } from '@nforce/shared';
import type { ApiError } from '../../lib/apiClient';
import { useApplyToFixture, useMyAssignments, useWithdrawAssignment } from './hooks';

const STATUS_COLOR: Record<string, string> = {
  APPLIED: '#a60',
  ACCEPTED: '#080',
  DECLINED: '#c00',
  WITHDRAWN: '#777',
};

/** Umpire view: apply to fixtures and track assignment status. */
export default function MyAssignments() {
  const { data, isLoading, isError } = useMyAssignments({ page: 1, pageSize: 50 });
  const apply = useApplyToFixture();

  const [fixtureId, setFixtureId] = useState('');
  const [role, setRole] = useState<(typeof UMPIRE_ROLES)[number]>('MAIN');

  const onApply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fixtureId) return;
    apply.mutate({ fixtureId, role }, { onSuccess: () => setFixtureId('') });
  };

  return (
    <section>
      <h2>My umpire assignments</h2>
      <p style={{ color: '#555' }}>
        Find a fixture id on any tournament’s page, then apply for a role. The organizer accepts or declines.
      </p>

      <form onSubmit={onApply} style={{ display: 'grid', gap: '0.5rem', maxWidth: 480, margin: '1rem 0' }}>
        <label>
          Fixture id
          <input value={fixtureId} onChange={(e) => setFixtureId(e.target.value)} style={{ width: '100%' }} />
        </label>
        <label>
          Role
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as (typeof UMPIRE_ROLES)[number])}
            style={{ width: '100%' }}
          >
            {UMPIRE_ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" disabled={apply.isPending || !fixtureId}>
          Apply
        </button>
        {apply.isError && (
          <p style={{ color: '#c00' }}>{(apply.error as unknown as ApiError)?.message ?? 'Could not apply.'}</p>
        )}
      </form>

      {isLoading && <p>Loading…</p>}
      {isError && <p>Could not load your assignments.</p>}
      {data && data.items.length === 0 && <p>You haven’t applied to any fixtures yet.</p>}

      <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: '0.75rem' }}>
        {data?.items.map((a) => <AssignmentRow key={a.id} assignment={a} />)}
      </ul>
    </section>
  );
}

function AssignmentRow({ assignment }: { assignment: PublicUmpireAssignment }) {
  const withdraw = useWithdrawAssignment();
  const canWithdraw = assignment.status === 'APPLIED' || assignment.status === 'ACCEPTED';

  return (
    <li style={{ border: '1px solid #ddd', borderRadius: 8, padding: '0.75rem 1rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '1rem' }}>
        <div>
          <span style={{ fontWeight: 600 }}>{assignment.role}</span>{' '}
          <span style={{ fontSize: '0.8rem', color: STATUS_COLOR[assignment.status] ?? '#555' }}>
            ({assignment.status})
          </span>
          <div style={{ fontSize: '0.85rem', color: '#555' }}>
            {new Date(assignment.startTime).toLocaleString()} → {new Date(assignment.endTime).toLocaleString()}
          </div>
        </div>
        {canWithdraw && (
          <button disabled={withdraw.isPending} onClick={() => withdraw.mutate(assignment.id)} style={{ whiteSpace: 'nowrap' }}>
            Withdraw
          </button>
        )}
      </div>
      {withdraw.isError && (
        <p style={{ color: '#c00', margin: '0.5rem 0 0' }}>
          {(withdraw.error as unknown as ApiError)?.message ?? 'Could not withdraw.'}
        </p>
      )}
    </li>
  );
}
