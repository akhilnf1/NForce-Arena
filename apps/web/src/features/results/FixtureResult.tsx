import { useState } from 'react';
import { RESULT_OUTCOMES, type PublicFixture, type PublicResult, type ResultOutcome } from '@nforce/shared';
import type { ApiError } from '../../lib/apiClient';
import { useEnterResult, useFixtureResult } from './hooks';

/** Optional-number input state kept as strings; '' → undefined on submit. */
const numOrUndef = (s: string) => (s === '' ? undefined : Number(s));

/**
 * Per-fixture result: shows the posted result to everyone, and (for the fixture's
 * organizer) an entry/update form. Embedded in a fixture row.
 */
export default function FixtureResult({ fixture, canManage }: { fixture: PublicFixture; canManage: boolean }) {
  const { data } = useFixtureResult(fixture.id);
  const result = data?.result ?? null;
  const [editing, setEditing] = useState(false);

  return (
    <div style={{ marginTop: '0.75rem', borderTop: '1px dashed #eee', paddingTop: '0.5rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.75rem' }}>
        <strong style={{ fontSize: '0.85rem' }}>Result</strong>
        {canManage && fixture.homeTeam && fixture.awayTeam && (
          <button style={{ fontSize: '0.8rem' }} onClick={() => setEditing((v) => !v)}>
            {editing ? 'Close' : result ? 'Edit result' : 'Enter result'}
          </button>
        )}
      </div>

      {result ? (
        <p style={{ fontSize: '0.85rem', margin: '0.25rem 0' }}>
          <span style={{ fontWeight: 600 }}>{result.outcome}</span>
          {result.homeRuns != null && (
            <>
              {' '}
              — {fixture.homeTeam?.name} {result.homeRuns}/{result.homeWickets ?? 0}
              {result.homeOvers != null ? ` (${result.homeOvers})` : ''} vs {fixture.awayTeam?.name} {result.awayRuns}/
              {result.awayWickets ?? 0}
              {result.awayOvers != null ? ` (${result.awayOvers})` : ''}
            </>
          )}
          {result.summary ? <span style={{ color: '#555' }}> · {result.summary}</span> : null}
        </p>
      ) : (
        <p style={{ fontSize: '0.85rem', color: '#777', margin: '0.25rem 0' }}>Not entered yet.</p>
      )}
      {canManage && (!fixture.homeTeam || !fixture.awayTeam) && (
        <p style={{ fontSize: '0.8rem', color: '#a60', margin: '0.25rem 0' }}>
          Assign both teams before entering a result.
        </p>
      )}

      {editing && fixture.homeTeam && fixture.awayTeam && (
        <ResultForm fixture={fixture} existing={result} onDone={() => setEditing(false)} />
      )}
    </div>
  );
}

const str = (n: number | null | undefined) => (n == null ? '' : String(n));

function ResultForm({
  fixture,
  existing,
  onDone,
}: {
  fixture: PublicFixture;
  existing: PublicResult | null;
  onDone: () => void;
}) {
  const enter = useEnterResult(fixture.id, fixture.tournamentId);

  const [outcome, setOutcome] = useState<ResultOutcome>(existing?.outcome ?? 'WIN');
  const [winnerTeamId, setWinnerTeamId] = useState(existing?.winnerTeamId ?? fixture.homeTeam!.id);
  const [homeRuns, setHomeRuns] = useState(str(existing?.homeRuns));
  const [homeWickets, setHomeWickets] = useState(str(existing?.homeWickets));
  const [homeOvers, setHomeOvers] = useState(str(existing?.homeOvers));
  const [awayRuns, setAwayRuns] = useState(str(existing?.awayRuns));
  const [awayWickets, setAwayWickets] = useState(str(existing?.awayWickets));
  const [awayOvers, setAwayOvers] = useState(str(existing?.awayOvers));
  const [summary, setSummary] = useState(existing?.summary ?? '');

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    enter.mutate(
      {
        outcome,
        winnerTeamId: outcome === 'WIN' ? winnerTeamId : undefined,
        homeRuns: numOrUndef(homeRuns),
        homeWickets: numOrUndef(homeWickets),
        homeOvers: numOrUndef(homeOvers),
        awayRuns: numOrUndef(awayRuns),
        awayWickets: numOrUndef(awayWickets),
        awayOvers: numOrUndef(awayOvers),
        summary: summary || undefined,
      },
      { onSuccess: onDone },
    );
  };

  const cell: React.CSSProperties = { width: 70 };

  return (
    <form onSubmit={onSubmit} style={{ display: 'grid', gap: '0.4rem', margin: '0.4rem 0', fontSize: '0.85rem' }}>
      <label>
        Outcome{' '}
        <select value={outcome} onChange={(e) => setOutcome(e.target.value as ResultOutcome)}>
          {RESULT_OUTCOMES.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      </label>
      {outcome === 'WIN' && (
        <label>
          Winner{' '}
          <select value={winnerTeamId} onChange={(e) => setWinnerTeamId(e.target.value)}>
            <option value={fixture.homeTeam!.id}>{fixture.homeTeam!.name}</option>
            <option value={fixture.awayTeam!.id}>{fixture.awayTeam!.name}</option>
          </select>
        </label>
      )}
      <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={{ width: 90 }}>{fixture.homeTeam!.name}</span>
        <input style={cell} type="number" min={0} placeholder="runs" value={homeRuns} onChange={(e) => setHomeRuns(e.target.value)} />
        <input style={cell} type="number" min={0} max={10} placeholder="wkts" value={homeWickets} onChange={(e) => setHomeWickets(e.target.value)} />
        <input style={cell} type="number" min={0} step="0.1" placeholder="overs" value={homeOvers} onChange={(e) => setHomeOvers(e.target.value)} />
      </div>
      <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={{ width: 90 }}>{fixture.awayTeam!.name}</span>
        <input style={cell} type="number" min={0} placeholder="runs" value={awayRuns} onChange={(e) => setAwayRuns(e.target.value)} />
        <input style={cell} type="number" min={0} max={10} placeholder="wkts" value={awayWickets} onChange={(e) => setAwayWickets(e.target.value)} />
        <input style={cell} type="number" min={0} step="0.1" placeholder="overs" value={awayOvers} onChange={(e) => setAwayOvers(e.target.value)} />
      </div>
      <input placeholder="Summary (optional)" value={summary} onChange={(e) => setSummary(e.target.value)} />
      <div>
        <button type="submit" disabled={enter.isPending}>
          Save result
        </button>
      </div>
      {enter.isError && (
        <p style={{ color: '#c00', margin: 0 }}>{(enter.error as unknown as ApiError)?.message ?? 'Could not save result.'}</p>
      )}
    </form>
  );
}
