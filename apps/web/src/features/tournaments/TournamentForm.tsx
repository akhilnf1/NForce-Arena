import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { TOURNAMENT_FORMATS } from '@nforce/shared';
import type {
  CreateTournamentInput,
  PublicTournament,
  TournamentFormat,
  UpdateTournamentInput,
} from '@nforce/shared';
import type { ApiError } from '../../lib/apiClient';
import { useCreateTournament, useTournament, useUpdateTournament } from './hooks';

interface FormState {
  name: string;
  description: string;
  format: TournamentFormat;
  startDate: string;
  endDate: string;
  registrationOpensAt: string;
  registrationClosesAt: string;
  minAge: string;
  maxAge: string;
  maxTeams: string;
  location: string;
  pointsWin: string;
  pointsTie: string;
  pointsNoResult: string;
  pointsLoss: string;
}

const EMPTY: FormState = {
  name: '',
  description: '',
  format: 'LEAGUE',
  startDate: '',
  endDate: '',
  registrationOpensAt: '',
  registrationClosesAt: '',
  minAge: '',
  maxAge: '',
  maxTeams: '',
  location: '',
  pointsWin: '2',
  pointsTie: '1',
  pointsNoResult: '1',
  pointsLoss: '0',
};

// `2026-06-01T10:00:00.000Z` → `2026-06-01T10:00` for <input type="datetime-local">.
const toLocalInput = (iso: string | null): string => (iso ? iso.slice(0, 16) : '');
const num = (s: string): number | undefined => (s.trim() === '' ? undefined : Number(s));
const optDate = (s: string): Date | undefined => (s.trim() === '' ? undefined : new Date(s));

function fromTournament(t: PublicTournament): FormState {
  return {
    name: t.name,
    description: t.description ?? '',
    format: t.format,
    startDate: toLocalInput(t.startDate),
    endDate: toLocalInput(t.endDate),
    registrationOpensAt: toLocalInput(t.registrationOpensAt),
    registrationClosesAt: toLocalInput(t.registrationClosesAt),
    minAge: t.minAge?.toString() ?? '',
    maxAge: t.maxAge?.toString() ?? '',
    maxTeams: t.maxTeams?.toString() ?? '',
    location: t.location ?? '',
    pointsWin: String(t.pointsWin),
    pointsTie: String(t.pointsTie),
    pointsNoResult: String(t.pointsNoResult),
    pointsLoss: String(t.pointsLoss),
  };
}

export default function TournamentForm() {
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);
  const navigate = useNavigate();

  const existing = useTournament(id, { own: true });
  const create = useCreateTournament();
  const update = useUpdateTournament(id ?? '');

  const [form, setForm] = useState<FormState>(EMPTY);
  const [error, setError] = useState<string | null>(null);

  const status = existing.data?.tournament.status;
  // After a tournament leaves DRAFT only a safe subset of fields is editable.
  const locked = isEdit && status !== undefined && status !== 'DRAFT';

  useEffect(() => {
    if (isEdit && existing.data) setForm(fromTournament(existing.data.tournament));
  }, [isEdit, existing.data]);

  const set = (key: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      if (isEdit) {
        const payload: UpdateTournamentInput = locked
          ? {
              description: form.description || null,
              location: form.location || null,
              pointsWin: Number(form.pointsWin),
              pointsTie: Number(form.pointsTie),
              pointsNoResult: Number(form.pointsNoResult),
              pointsLoss: Number(form.pointsLoss),
            }
          : buildFull();
        await update.mutateAsync(payload);
        navigate(`/tournaments/${id}`);
      } else {
        const { tournament } = await create.mutateAsync(buildFull() as CreateTournamentInput);
        navigate(`/tournaments/${tournament.id}`);
      }
    } catch (err) {
      setError((err as ApiError).message ?? 'Something went wrong');
    }
  }

  function buildFull(): CreateTournamentInput {
    return {
      name: form.name,
      description: form.description || undefined,
      format: form.format,
      startDate: new Date(form.startDate),
      endDate: new Date(form.endDate),
      registrationOpensAt: optDate(form.registrationOpensAt),
      registrationClosesAt: optDate(form.registrationClosesAt),
      minAge: num(form.minAge),
      maxAge: num(form.maxAge),
      maxTeams: num(form.maxTeams),
      location: form.location || undefined,
      pointsWin: Number(form.pointsWin),
      pointsTie: Number(form.pointsTie),
      pointsNoResult: Number(form.pointsNoResult),
      pointsLoss: Number(form.pointsLoss),
    } as CreateTournamentInput;
  }

  if (isEdit && existing.isLoading) return <p>Loading…</p>;
  if (isEdit && existing.isError) return <p>Could not load this tournament (or you can’t manage it).</p>;

  const field = { display: 'block', marginBottom: '0.75rem' } as const;

  return (
    <section>
      <h2>{isEdit ? 'Edit tournament' : 'New tournament'}</h2>
      {locked && (
        <p style={{ color: '#a60' }}>
          This tournament is {status}. Only description, location and points can be changed now.
        </p>
      )}
      <form onSubmit={onSubmit} style={{ maxWidth: 520 }}>
        <label style={field}>
          Name
          <input value={form.name} onChange={set('name')} required disabled={locked} />
        </label>
        <label style={field}>
          Description
          <textarea value={form.description} onChange={set('description')} rows={3} />
        </label>
        <label style={field}>
          Format
          <select value={form.format} onChange={set('format')} disabled={locked}>
            {TOURNAMENT_FORMATS.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </label>
        <label style={field}>
          Start
          <input type="datetime-local" value={form.startDate} onChange={set('startDate')} required={!isEdit} disabled={locked} />
        </label>
        <label style={field}>
          End
          <input type="datetime-local" value={form.endDate} onChange={set('endDate')} required={!isEdit} disabled={locked} />
        </label>
        <label style={field}>
          Registration opens
          <input type="datetime-local" value={form.registrationOpensAt} onChange={set('registrationOpensAt')} disabled={locked} />
        </label>
        <label style={field}>
          Registration closes
          <input type="datetime-local" value={form.registrationClosesAt} onChange={set('registrationClosesAt')} disabled={locked} />
        </label>
        <label style={field}>
          Location
          <input value={form.location} onChange={set('location')} />
        </label>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <label style={field}>
            Min age
            <input type="number" value={form.minAge} onChange={set('minAge')} disabled={locked} />
          </label>
          <label style={field}>
            Max age
            <input type="number" value={form.maxAge} onChange={set('maxAge')} disabled={locked} />
          </label>
          <label style={field}>
            Max teams
            <input type="number" value={form.maxTeams} onChange={set('maxTeams')} disabled={locked} />
          </label>
        </div>
        <fieldset style={{ marginBottom: '0.75rem' }}>
          <legend>Standings points</legend>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <label>
              Win
              <input type="number" value={form.pointsWin} onChange={set('pointsWin')} />
            </label>
            <label>
              Tie
              <input type="number" value={form.pointsTie} onChange={set('pointsTie')} />
            </label>
            <label>
              No result
              <input type="number" value={form.pointsNoResult} onChange={set('pointsNoResult')} />
            </label>
            <label>
              Loss
              <input type="number" value={form.pointsLoss} onChange={set('pointsLoss')} />
            </label>
          </div>
        </fieldset>

        {error && <p style={{ color: 'crimson' }}>{error}</p>}
        <button type="submit" disabled={create.isPending || update.isPending}>
          {isEdit ? 'Save changes' : 'Create tournament'}
        </button>
      </form>
    </section>
  );
}
