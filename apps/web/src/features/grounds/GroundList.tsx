import { useState } from 'react';
import { useGrounds } from './hooks';

const PAGE_SIZE = 12;

/** Public browse of ACTIVE grounds. */
export default function GroundList() {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);

  const { data, isLoading, isError } = useGrounds({ q: q || undefined, page, pageSize: PAGE_SIZE });
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <section>
      <h2>Grounds</h2>

      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', margin: '1rem 0' }}>
        <input
          placeholder="Search by name…"
          value={q}
          onChange={(e) => {
            setPage(1);
            setQ(e.target.value);
          }}
        />
      </div>

      {isLoading && <p>Loading…</p>}
      {isError && <p>Could not load grounds.</p>}
      {data && data.items.length === 0 && <p>No grounds found.</p>}

      <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: '0.75rem' }}>
        {data?.items.map((g) => (
          <li key={g.id} style={{ border: '1px solid #ddd', borderRadius: 8, padding: '0.75rem 1rem' }}>
            <div style={{ fontWeight: 600 }}>{g.name}</div>
            <div style={{ fontSize: '0.85rem', color: '#555' }}>
              {g.address ? `${g.address} · ` : ''}
              {g.pitchType ? `${g.pitchType} pitch · ` : ''}
              {g.capacity != null ? `capacity ${g.capacity.toLocaleString()}` : 'capacity n/a'}
            </div>
          </li>
        ))}
      </ul>

      {data && data.total > 0 && (
        <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', marginTop: '1rem' }}>
          <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Previous
          </button>
          <span>
            Page {page} of {totalPages}
          </span>
          <button disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
            Next
          </button>
        </div>
      )}
    </section>
  );
}
