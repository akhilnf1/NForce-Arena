import { useStandings } from './hooks';

const TH: React.CSSProperties = { textAlign: 'right', padding: '0.25rem 0.5rem', fontWeight: 600, color: '#555' };
const TD: React.CSSProperties = { textAlign: 'right', padding: '0.25rem 0.5rem' };
const LEFT: React.CSSProperties = { textAlign: 'left' };

/** Public standings table for a tournament (recomputed on every result entry). */
export default function StandingsTable({ tournamentId }: { tournamentId: string }) {
  const { data, isLoading, isError } = useStandings(tournamentId);

  if (isLoading) return <p>Loading…</p>;
  if (isError) return <p>Could not load standings.</p>;
  if (!data || data.items.length === 0) return <p>No standings yet — enter a result to populate the table.</p>;

  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: '0.9rem' }}>
        <thead>
          <tr style={{ borderBottom: '2px solid #ddd' }}>
            <th style={{ ...TH, ...LEFT }}>#</th>
            <th style={{ ...TH, ...LEFT }}>Team</th>
            <th style={TH}>P</th>
            <th style={TH}>W</th>
            <th style={TH}>L</th>
            <th style={TH}>T</th>
            <th style={TH}>NR</th>
            <th style={TH}>Pts</th>
            <th style={TH}>NRR</th>
          </tr>
        </thead>
        <tbody>
          {data.items.map((s) => (
            <tr key={s.id} style={{ borderBottom: '1px solid #eee' }}>
              <td style={{ ...TD, ...LEFT }}>{s.rank ?? '–'}</td>
              <td style={{ ...TD, ...LEFT, fontWeight: 600 }}>{s.team.name}</td>
              <td style={TD}>{s.played}</td>
              <td style={TD}>{s.won}</td>
              <td style={TD}>{s.lost}</td>
              <td style={TD}>{s.tied}</td>
              <td style={TD}>{s.noResult}</td>
              <td style={{ ...TD, fontWeight: 600 }}>{s.points}</td>
              <td style={TD}>{s.netRunRate === null ? '–' : s.netRunRate.toFixed(3)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
