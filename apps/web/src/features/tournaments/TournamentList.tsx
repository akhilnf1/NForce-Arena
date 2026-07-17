import { useState } from 'react';
import { Link } from 'react-router-dom';
import { TOURNAMENT_FORMATS, TOURNAMENT_STATUSES } from '@nforce/shared';
import type { TournamentFormat, TournamentStatus } from '@nforce/shared';
import { useTournaments } from './hooks';

const PAGE_SIZE = 12;

// DRAFT is never returned by the public endpoint — omit it from the filter.
const PUBLIC_STATUSES = TOURNAMENT_STATUSES.filter((s) => s !== 'DRAFT');

export default function TournamentList() {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<TournamentStatus | ''>('');
  const [format, setFormat] = useState<TournamentFormat | ''>('');
  const [page, setPage] = useState(1);

  const { data, isLoading, isError } = useTournaments({
    q: q || undefined,
    status: status || undefined,
    format: format || undefined,
    page,
    pageSize: PAGE_SIZE,
  });

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <section>
      <h2>Tournaments</h2>

      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', margin: '1rem 0' }}>
        <input
          placeholder="Search by name…"
          value={q}
          onChange={(e) => {
            setPage(1);
            setQ(e.target.value);
          }}
        />
        <select
          value={status}
          onChange={(e) => {
            setPage(1);
            setStatus(e.target.value as TournamentStatus | '');
          }}
        >
          <option value="">All statuses</option>
          {PUBLIC_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          value={format}
          onChange={(e) => {
            setPage(1);
            setFormat(e.target.value as TournamentFormat | '');
          }}
        >
          <option value="">All formats</option>
          {TOURNAMENT_FORMATS.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </select>
      </div>

      {isLoading && <p>Loading…</p>}
      {isError && <p>Could not load tournaments.</p>}
      {data && data.items.length === 0 && <p>No tournaments found.</p>}

      <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: '0.75rem' }}>
        {data?.items.map((t) => (
          <li key={t.id} style={{ border: '1px solid #ddd', borderRadius: 8, padding: '0.75rem 1rem' }}>
            <Link to={`/tournaments/${t.id}`} style={{ fontWeight: 600 }}>
              {t.name}
            </Link>
            <div style={{ fontSize: '0.85rem', color: '#555' }}>
              {t.format} · {t.status} · {new Date(t.startDate).toLocaleDateString()} –{' '}
              {new Date(t.endDate).toLocaleDateString()}
              {t.location ? ` · ${t.location}` : ''}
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
