import { Link, useNavigate, useParams } from 'react-router-dom';
import type { PublicTournament } from '@nforce/shared';
import { useAuth } from '../auth/AuthContext';
import RegisterButton from '../registrations/RegisterButton';
import TournamentRegistrations from '../registrations/TournamentRegistrations';
import TournamentFixtures from '../fixtures/TournamentFixtures';
import StandingsTable from '../results/StandingsTable';
import { useDeleteTournament, useTournament, useTransitionTournament } from './hooks';
import { ACTION_LABELS, ALLOWED_ACTIONS } from './transitions';

function Row({ label, value }: { label: string; value: string | number | null }) {
  if (value === null || value === '') return null;
  return (
    <div style={{ display: 'flex', gap: '0.5rem' }}>
      <dt style={{ width: 180, color: '#555' }}>{label}</dt>
      <dd style={{ margin: 0 }}>{value}</dd>
    </div>
  );
}

function ManageControls({ t }: { t: PublicTournament }) {
  const navigate = useNavigate();
  const transition = useTransitionTournament(t.id);
  const del = useDeleteTournament();
  const actions = ALLOWED_ACTIONS[t.status];

  return (
    <div style={{ borderTop: '1px solid #eee', marginTop: '1rem', paddingTop: '1rem' }}>
      <h3>Manage</h3>
      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        <Link to={`/tournaments/${t.id}/edit`}>
          <button>Edit</button>
        </Link>
        {actions.map((a) => (
          <button key={a} disabled={transition.isPending} onClick={() => transition.mutate(a)}>
            {ACTION_LABELS[a]}
          </button>
        ))}
        {t.status === 'DRAFT' && (
          <button
            disabled={del.isPending}
            onClick={() => del.mutate(t.id, { onSuccess: () => navigate('/tournaments/mine') })}
          >
            Delete
          </button>
        )}
      </div>
      {transition.isError && <p style={{ color: 'crimson' }}>Action not allowed for this status.</p>}
    </div>
  );
}

export default function TournamentDetail() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { data, isLoading, isError } = useTournament(id);

  if (isLoading) return <p>Loading…</p>;
  if (isError || !data) return <p>Tournament not found.</p>;

  const t = data.tournament;
  const canManage = user && (user.id === t.organizerId || user.roles.includes('PLATFORM_ADMIN'));

  return (
    <section>
      <p>
        <Link to="/tournaments">← All tournaments</Link>
      </p>
      <h2>{t.name}</h2>
      <p style={{ color: '#555' }}>
        {t.format} · {t.status}
      </p>
      {t.description && <p>{t.description}</p>}

      <dl style={{ display: 'grid', gap: '0.35rem' }}>
        <Row label="Starts" value={new Date(t.startDate).toLocaleString()} />
        <Row label="Ends" value={new Date(t.endDate).toLocaleString()} />
        <Row
          label="Registration opens"
          value={t.registrationOpensAt ? new Date(t.registrationOpensAt).toLocaleString() : null}
        />
        <Row
          label="Registration closes"
          value={t.registrationClosesAt ? new Date(t.registrationClosesAt).toLocaleString() : null}
        />
        <Row label="Location" value={t.location} />
        <Row label="Max teams" value={t.maxTeams} />
        <Row
          label="Age eligibility"
          value={t.minAge !== null || t.maxAge !== null ? `${t.minAge ?? '–'} to ${t.maxAge ?? '–'}` : null}
        />
        <Row
          label="Points (W/T/NR/L)"
          value={`${t.pointsWin} / ${t.pointsTie} / ${t.pointsNoResult} / ${t.pointsLoss}`}
        />
      </dl>

      <div style={{ marginTop: '1rem' }}>
        <RegisterButton tournament={t} />
      </div>

      {canManage && <ManageControls t={t} />}

      {canManage && (
        <div style={{ borderTop: '1px solid #eee', marginTop: '1rem', paddingTop: '1rem' }}>
          <h3>Registrations</h3>
          <TournamentRegistrations tournamentId={t.id} />
        </div>
      )}

      <div style={{ borderTop: '1px solid #eee', marginTop: '1rem', paddingTop: '1rem' }}>
        <h3>Fixtures</h3>
        <TournamentFixtures tournamentId={t.id} canManage={!!canManage} />
      </div>

      <div style={{ borderTop: '1px solid #eee', marginTop: '1rem', paddingTop: '1rem' }}>
        <h3>Standings</h3>
        <StandingsTable tournamentId={t.id} />
      </div>
    </section>
  );
}
