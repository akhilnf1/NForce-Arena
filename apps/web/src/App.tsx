import { useQuery } from '@tanstack/react-query';
import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { apiFetch } from './lib/apiClient';
import { useAuth } from './features/auth/AuthContext';
import TournamentList from './features/tournaments/TournamentList';
import TournamentDetail from './features/tournaments/TournamentDetail';
import TournamentForm from './features/tournaments/TournamentForm';
import MyTournaments from './features/tournaments/MyTournaments';
import MyRegistrations from './features/registrations/MyRegistrations';
import MyTeams from './features/teams/MyTeams';
import TeamDetail from './features/teams/TeamDetail';
import MyInvitations from './features/teams/MyInvitations';
import GroundList from './features/grounds/GroundList';
import MyGrounds from './features/grounds/MyGrounds';
import MyBookings from './features/bookings/MyBookings';
import IncomingBookings from './features/bookings/IncomingBookings';
import MyFixtures from './features/fixtures/MyFixtures';
import MyAssignments from './features/umpires/MyAssignments';
import Notifications from './features/notifications/Notifications';
import { useUnreadCount } from './features/notifications/hooks';

function HealthBadge() {
  const { data, isError, isLoading } = useQuery({
    queryKey: ['health'],
    queryFn: () => apiFetch<{ status: string }>('/health'),
  });

  const label = isLoading ? 'checking…' : isError ? 'unreachable' : (data?.status ?? 'unknown');
  return <span>API: {label}</span>;
}

/** Nav link to the feed with an unread-count badge. */
function NotificationsLink() {
  const { data } = useUnreadCount();
  const count = data?.count ?? 0;
  return (
    <Link to="/notifications">
      Notifications
      {count > 0 && (
        <span
          style={{
            marginLeft: 4,
            background: '#c00',
            color: '#fff',
            borderRadius: 10,
            padding: '0 6px',
            fontSize: '0.75rem',
          }}
        >
          {count}
        </span>
      )}
    </Link>
  );
}

/** Gate organizer-only routes; anonymous users are bounced to the public list. */
function OrganizerRoute({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  if (isLoading) return <p>Loading…</p>;
  const allowed = user && (user.roles.includes('ORGANIZER') || user.roles.includes('PLATFORM_ADMIN'));
  return allowed ? <>{children}</> : <Navigate to="/tournaments" replace />;
}

/** Gate routes that just require any authenticated user. */
function AuthedRoute({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  if (isLoading) return <p>Loading…</p>;
  return user ? <>{children}</> : <Navigate to="/tournaments" replace />;
}

/** Gate team-manager-only routes. */
function TeamManagerRoute({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  if (isLoading) return <p>Loading…</p>;
  const allowed = user && (user.roles.includes('TEAM_MANAGER') || user.roles.includes('PLATFORM_ADMIN'));
  return allowed ? <>{children}</> : <Navigate to="/tournaments" replace />;
}

/** Gate ground-owner-only routes. */
function GroundOwnerRoute({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  if (isLoading) return <p>Loading…</p>;
  const allowed = user && (user.roles.includes('GROUND_OWNER') || user.roles.includes('PLATFORM_ADMIN'));
  return allowed ? <>{children}</> : <Navigate to="/grounds" replace />;
}

/** Gate umpire-only routes. */
function UmpireRoute({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  if (isLoading) return <p>Loading…</p>;
  const allowed = user && (user.roles.includes('UMPIRE') || user.roles.includes('PLATFORM_ADMIN'));
  return allowed ? <>{children}</> : <Navigate to="/tournaments" replace />;
}

export default function App() {
  const { user } = useAuth();
  const isOrganizer = user && (user.roles.includes('ORGANIZER') || user.roles.includes('PLATFORM_ADMIN'));
  const isTeamManager = user && (user.roles.includes('TEAM_MANAGER') || user.roles.includes('PLATFORM_ADMIN'));
  const isGroundOwner = user && (user.roles.includes('GROUND_OWNER') || user.roles.includes('PLATFORM_ADMIN'));
  const isUmpire = user && (user.roles.includes('UMPIRE') || user.roles.includes('PLATFORM_ADMIN'));

  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: '2rem', maxWidth: 900, margin: '0 auto' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <h1 style={{ margin: 0 }}>
          <Link to="/" style={{ textDecoration: 'none', color: 'inherit' }}>
            NForce Arena
          </Link>
        </h1>
        <nav style={{ display: 'flex', gap: '1rem' }}>
          <Link to="/tournaments">Tournaments</Link>
          <Link to="/grounds">Grounds</Link>
          {isOrganizer && <Link to="/tournaments/mine">My tournaments</Link>}
          {isTeamManager && <Link to="/teams/mine">My teams</Link>}
          {isGroundOwner && <Link to="/grounds/mine">My grounds</Link>}
          {isGroundOwner && <Link to="/bookings/incoming">Incoming bookings</Link>}
          {isOrganizer && <Link to="/bookings/mine">My bookings</Link>}
          {isOrganizer && <Link to="/fixtures/mine">My fixtures</Link>}
          {isUmpire && <Link to="/umpires/mine">My umpiring</Link>}
          {user && <Link to="/registrations/mine">My registrations</Link>}
          {user && <Link to="/teams/invitations">My invitations</Link>}
          {user && <NotificationsLink />}
          <HealthBadge />
        </nav>
      </header>

      <div style={{ marginTop: '1.5rem' }}>
        <Routes>
          <Route path="/" element={<Navigate to="/tournaments" replace />} />
          <Route path="/tournaments" element={<TournamentList />} />
          <Route
            path="/tournaments/mine"
            element={
              <OrganizerRoute>
                <MyTournaments />
              </OrganizerRoute>
            }
          />
          <Route
            path="/tournaments/new"
            element={
              <OrganizerRoute>
                <TournamentForm />
              </OrganizerRoute>
            }
          />
          <Route
            path="/tournaments/:id/edit"
            element={
              <OrganizerRoute>
                <TournamentForm />
              </OrganizerRoute>
            }
          />
          <Route
            path="/registrations/mine"
            element={
              <AuthedRoute>
                <MyRegistrations />
              </AuthedRoute>
            }
          />
          <Route
            path="/teams/mine"
            element={
              <TeamManagerRoute>
                <MyTeams />
              </TeamManagerRoute>
            }
          />
          <Route
            path="/teams/invitations"
            element={
              <AuthedRoute>
                <MyInvitations />
              </AuthedRoute>
            }
          />
          <Route
            path="/teams/:id"
            element={
              <AuthedRoute>
                <TeamDetail />
              </AuthedRoute>
            }
          />
          <Route path="/grounds" element={<GroundList />} />
          <Route
            path="/grounds/mine"
            element={
              <GroundOwnerRoute>
                <MyGrounds />
              </GroundOwnerRoute>
            }
          />
          <Route
            path="/bookings/mine"
            element={
              <OrganizerRoute>
                <MyBookings />
              </OrganizerRoute>
            }
          />
          <Route
            path="/bookings/incoming"
            element={
              <GroundOwnerRoute>
                <IncomingBookings />
              </GroundOwnerRoute>
            }
          />
          <Route
            path="/fixtures/mine"
            element={
              <OrganizerRoute>
                <MyFixtures />
              </OrganizerRoute>
            }
          />
          <Route
            path="/umpires/mine"
            element={
              <UmpireRoute>
                <MyAssignments />
              </UmpireRoute>
            }
          />
          <Route
            path="/notifications"
            element={
              <AuthedRoute>
                <Notifications />
              </AuthedRoute>
            }
          />
          <Route path="/tournaments/:id" element={<TournamentDetail />} />
          <Route path="*" element={<p>Not found.</p>} />
        </Routes>
      </div>
    </main>
  );
}
