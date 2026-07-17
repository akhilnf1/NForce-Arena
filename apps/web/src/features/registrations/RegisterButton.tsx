import { useState } from 'react';
import type { PublicTournament } from '@nforce/shared';
import type { ApiError } from '../../lib/apiClient';
import { useAuth } from '../auth/AuthContext';
import { useRegister } from './hooks';

/** Self-registration control shown to logged-in players on a tournament page. */
export default function RegisterButton({ tournament }: { tournament: PublicTournament }) {
  const { user } = useAuth();
  const register = useRegister();
  const [error, setError] = useState<string | null>(null);

  // Only players may self-register, and only while registration is open.
  if (!user || !user.roles.includes('PLAYER')) return null;
  if (tournament.status !== 'REGISTRATION_OPEN') {
    return <p style={{ color: '#777' }}>Registration is not currently open.</p>;
  }

  if (register.isSuccess) {
    return <p style={{ color: 'green' }}>Registration submitted — pending organizer approval.</p>;
  }

  return (
    <div>
      <button
        disabled={register.isPending}
        onClick={() => {
          setError(null);
          register.mutate(
            { tournamentId: tournament.id },
            { onError: (e) => setError((e as unknown as ApiError).message ?? 'Could not register') },
          );
        }}
      >
        Register for this tournament
      </button>
      {error && <p style={{ color: 'crimson' }}>{error}</p>}
    </div>
  );
}
