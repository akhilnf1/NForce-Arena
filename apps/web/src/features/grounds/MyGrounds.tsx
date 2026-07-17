import { useState } from 'react';
import type { PublicGround } from '@nforce/shared';
import type { ApiError } from '../../lib/apiClient';
import { useCreateGround, useDeleteGround, useMyGrounds, useUpdateGround } from './hooks';

/** Ground-owner dashboard: register grounds and manage their status. */
export default function MyGrounds() {
  const { data, isLoading, isError } = useMyGrounds({ page: 1, pageSize: 50 });
  const create = useCreateGround();

  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [capacity, setCapacity] = useState('');
  const [pitchType, setPitchType] = useState('');

  const onCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    create.mutate(
      {
        name: trimmed,
        address: address.trim() || undefined,
        pitchType: pitchType.trim() || undefined,
        capacity: capacity.trim() ? Number(capacity) : undefined,
      },
      {
        onSuccess: () => {
          setName('');
          setAddress('');
          setCapacity('');
          setPitchType('');
        },
      },
    );
  };

  return (
    <section>
      <h2>My grounds</h2>

      <form onSubmit={onCreate} style={{ display: 'grid', gap: '0.5rem', maxWidth: 480, margin: '1rem 0' }}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ground name" maxLength={160} />
        <input
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="Address (optional)"
          maxLength={300}
        />
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <input
            value={capacity}
            onChange={(e) => setCapacity(e.target.value)}
            placeholder="Capacity"
            type="number"
            min={0}
            style={{ flex: 1 }}
          />
          <input
            value={pitchType}
            onChange={(e) => setPitchType(e.target.value)}
            placeholder="Pitch type (optional)"
            maxLength={80}
            style={{ flex: 1 }}
          />
        </div>
        <button type="submit" disabled={create.isPending || !name.trim()}>
          Register ground
        </button>
      </form>
      {create.isError && (
        <p style={{ color: '#c00' }}>
          {(create.error as unknown as ApiError)?.message ?? 'Could not register ground.'}
        </p>
      )}

      {isLoading && <p>Loading…</p>}
      {isError && <p>Could not load your grounds.</p>}
      {data && data.items.length === 0 && <p>You haven’t registered any grounds yet.</p>}

      <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: '0.75rem' }}>
        {data?.items.map((g) => <GroundRow key={g.id} ground={g} />)}
      </ul>
    </section>
  );
}

function GroundRow({ ground }: { ground: PublicGround }) {
  const update = useUpdateGround();
  const remove = useDeleteGround();
  const isActive = ground.status === 'ACTIVE';

  return (
    <li style={{ border: '1px solid #ddd', borderRadius: 8, padding: '0.75rem 1rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '1rem' }}>
        <div>
          <span style={{ fontWeight: 600 }}>{ground.name}</span>{' '}
          <span style={{ fontSize: '0.8rem', color: isActive ? '#080' : '#a60' }}>({ground.status})</span>
          <div style={{ fontSize: '0.85rem', color: '#555' }}>
            {ground.address ? `${ground.address} · ` : ''}
            {ground.pitchType ? `${ground.pitchType} pitch · ` : ''}
            {ground.capacity != null ? `capacity ${ground.capacity.toLocaleString()}` : 'capacity n/a'}
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', whiteSpace: 'nowrap' }}>
          <button
            disabled={update.isPending}
            onClick={() =>
              update.mutate({ id: ground.id, input: { status: isActive ? 'INACTIVE' : 'ACTIVE' } })
            }
          >
            {isActive ? 'Deactivate' : 'Activate'}
          </button>
          <button
            disabled={remove.isPending}
            onClick={() => {
              if (confirm(`Delete ground "${ground.name}"? This cannot be undone.`)) remove.mutate(ground.id);
            }}
          >
            Delete
          </button>
        </div>
      </div>
      {(update.isError || remove.isError) && (
        <p style={{ color: '#c00', margin: '0.5rem 0 0' }}>
          {((update.error ?? remove.error) as unknown as ApiError)?.message ?? 'Action failed.'}
        </p>
      )}
    </li>
  );
}
