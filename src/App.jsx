/**
 * App.jsx — top-level router.
 *
 * Public routes (no login required):
 *   /c/:slug          CongregationPage  — members follow along on their phone
 *   /projection/:id   ProjectionPage    — full-screen for second monitor
 *   /login            LoginPage
 *
 * Protected routes (redirect to /login if no session):
 *   /                 → /operator  (or /setup if profile incomplete)
 *   /operator         OperatorPage
 *   /admin            AdminPage
 *   /archive          ArchivePage
 *   /setup            SetupPage
 */

import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';

import LoginPage        from './pages/LoginPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import ResetPasswordPage  from './pages/ResetPasswordPage';
import SetupPage        from './pages/SetupPage';
import OperatorPage     from './pages/OperatorPage';
import AdminPage        from './pages/AdminPage';
import ArchivePage      from './pages/ArchivePage';
import SongsPage        from './pages/SongsPage';
import DashboardPage    from './pages/DashboardPage';
import SuperAdminPage   from './pages/SuperAdminPage';
import AccessControlPage from './pages/AccessControlPage';
import MembersPage      from './pages/MembersPage';
import EventsPage       from './pages/EventsPage';
import AnnouncementsPage from './pages/AnnouncementsPage';
import SermonReviewPage from './pages/SermonReviewPage';
import CongregationPage from './pages/CongregationPage';
import ProjectionPage   from './pages/ProjectionPage';
import ShemaBrand       from './components/ShemaBrand';

function ProtectedRoute({ children }) {
  const { session, profile, loading, isLocalMode } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0d1b2a] flex flex-col items-center justify-center gap-3">
        <ShemaBrand size="md" />
        <span className="text-[#d4af37] font-serif text-xl animate-pulse">Loading…</span>
      </div>
    );
  }

  if (!session) return <Navigate to="/login" replace />;

  // Platform owners never go through church onboarding.
  if (profile?.role === 'super_admin' && location.pathname === '/setup') {
    return <Navigate to="/superadmin" replace />;
  }

  // Local mode has church_id = 'local' — skip setup redirect
  if (!isLocalMode && profile && !profile.church_id && profile.role !== 'super_admin' && location.pathname !== '/setup') {
    return <Navigate to="/setup" replace />;
  }

  return children;
}

function SuperAdminRoute({ children }) {
  const { session, profile, loading } = useAuth();
  if (loading) return <div className="min-h-screen bg-[#0d1b2a] flex flex-col items-center justify-center gap-3"><ShemaBrand size="md" /><span className="text-[#d4af37] font-serif text-xl animate-pulse">Loading…</span></div>;
  if (!session) return <Navigate to="/login" replace />;
  if (profile?.role !== 'super_admin') return <Navigate to="/dashboard" replace />;
  return children;
}

function AppRoutes() {
  return (
    <Routes>
      {/* Public */}
      <Route path="/login"             element={<LoginPage />} />
      <Route path="/forgot-password"  element={<ForgotPasswordPage />} />
      <Route path="/reset-password"   element={<ResetPasswordPage />} />
      <Route path="/c/:slug"           element={<CongregationPage />} />
      <Route path="/projection/:id"    element={<ProjectionPage />} />

      {/* Protected */}
      <Route path="/setup"    element={<ProtectedRoute><SetupPage /></ProtectedRoute>} />
      <Route path="/operator" element={<ProtectedRoute><OperatorPage /></ProtectedRoute>} />
      <Route path="/admin"    element={<ProtectedRoute><AdminPage /></ProtectedRoute>} />
      <Route path="/archive"  element={<ProtectedRoute><ArchivePage /></ProtectedRoute>} />
      <Route path="/songs"    element={<ProtectedRoute><SongsPage /></ProtectedRoute>} />
      <Route path="/members"  element={<ProtectedRoute><MembersPage /></ProtectedRoute>} />
      <Route path="/events"   element={<ProtectedRoute><EventsPage /></ProtectedRoute>} />
      <Route path="/announcements" element={<ProtectedRoute><AnnouncementsPage /></ProtectedRoute>} />
      <Route path="/sermon-review" element={<ProtectedRoute><SermonReviewPage /></ProtectedRoute>} />
      <Route path="/dashboard" element={<ProtectedRoute><DashboardPage /></ProtectedRoute>} />
      <Route path="/superadmin" element={<ProtectedRoute><SuperAdminRoute><SuperAdminPage /></SuperAdminRoute></ProtectedRoute>} />
      <Route path="/superadmin/access" element={<ProtectedRoute><SuperAdminRoute><AccessControlPage /></SuperAdminRoute></ProtectedRoute>} />

      {/* Default: go to operator */}
      <Route path="*" element={<Navigate to="/operator" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AuthProvider>
  );
}
