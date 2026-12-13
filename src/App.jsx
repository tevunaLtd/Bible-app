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

import { useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Link, useLocation, useNavigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import WorkspaceSwitcher from './components/WorkspaceSwitcher';

import LoginPage        from './pages/LoginPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import ResetPasswordPage  from './pages/ResetPasswordPage';
import VerifyEmailPage    from './pages/VerifyEmailPage';
import SetupPage        from './pages/SetupPage';
import SignupWizardPage from './pages/SignupWizardPage';
import OperatorPage     from './pages/OperatorPage';
import VoiceDashboardPage from './pages/VoiceDashboardPage';
import VoiceEngineDiagnosticsPage from './pages/VoiceEngineDiagnosticsPage';
import VoiceRecognitionSettingsPage from './pages/VoiceRecognitionSettingsPage';
import ServicePlannerPage from './pages/ServicePlannerPage';
import ServiceTemplatesPage from './pages/ServiceTemplatesPage';
import ServiceSchedulerPage from './pages/ServiceSchedulerPage';
import AdminPage        from './pages/AdminPage';
import ArchivePage      from './pages/ArchivePage';
import SongsPage        from './pages/SongsPage';
import HymnalsPage      from './pages/HymnalsPage';
import MediaLibraryPage from './pages/MediaLibraryPage';
import DashboardPage    from './pages/DashboardPage';
import OrganisationDashboardPage from './pages/OrganisationDashboardPage';
import OrganisationChurchesPage from './pages/OrganisationChurchesPage';
import OrganisationBranchesPage from './pages/OrganisationBranchesPage';
import OrganisationSettingsPage from './pages/OrganisationSettingsPage';
import OrganisationChurchDetailsPage from './pages/OrganisationChurchDetailsPage';
import PlatformDashboardPage from './pages/PlatformDashboardPage';
import { OrganisationsDirectoryPage, OrganisationFormPage, OrganisationDetailsPage, ChurchesDirectoryPage, ChurchFormPage, ChurchDetailsPage, BranchesDirectoryPage, BranchFormPage, BranchDetailsPage } from './pages/TenantManagementPages';
import ChurchSubscriptionPage from './pages/ChurchSubscriptionPage';
import PlatformAuditPage from './pages/PlatformAuditPage';
import { MobileAnalyticsPage, SubscriptionAnalyticsPage, GeographyAnalyticsPage, ResourceAnalyticsPage, ModuleAnalyticsPage, DesktopAnalyticsPage } from './pages/PlatformAnalyticsPages';
import AccessControlPage from './pages/AccessControlPage';
import MembersPage      from './pages/MembersPage';
import CommunityPage    from './pages/CommunityPage';
import AttendancePage   from './pages/AttendancePage';
import DiscipleshipCarePage from './pages/DiscipleshipCarePage';
import DiscipleshipEnrollmentPage from './pages/DiscipleshipEnrollmentPage';
import EventProgramPage from './pages/EventProgramPage';
import EventRegistrationsPage from './pages/EventRegistrationsPage';
import NotificationsPage from './pages/NotificationsPage';
import NotificationPreferencesPage from './pages/NotificationPreferencesPage';
import GivingPage from './pages/GivingPage';
import StripeSettingsPage from './pages/StripeSettingsPage';
import { AccessControlOverviewPage, AdministratorsPage, AdministratorCreatePage, AdministratorDetailsPage, RolesPage, PermissionDirectoryPage, AssignmentsPage, AccessAuditPage } from './pages/AccessControlWorkspacePages';
import FinancePage from './pages/FinancePage';
import RequestsPage from './pages/RequestsPage';
import OperationsPage from './pages/OperationsPage';
import AuditLogPage from './pages/AuditLogPage';
import EventsPage       from './pages/EventsPage';
import AnnouncementsPage from './pages/AnnouncementsPage';
import SermonReviewPage from './pages/SermonReviewPage';
import SermonStudioPage from './pages/SermonStudioPage';
import CommunicationCentrePage from './pages/CommunicationCentrePage';
import CongregationPage from './pages/CongregationPage';
import ProjectionPage   from './pages/ProjectionPage';
import ThemesPage       from './pages/ThemesPage';
import ShemaBrand       from './components/ShemaBrand';

const NAV_GROUPS = [
  {
    label: 'Shema Voice',
    items: [
      { href: '/voice', label: 'Voice dashboard', icon: '⌂' },
      { href: '/operator', label: 'Live presentation', icon: '✦' },
      { href: '/service-planner', label: 'Service planner', icon: '≡' },
      { href: '/service-scheduler', label: 'Schedule', icon: '◷' },
      { href: '/service-templates', label: 'Service templates', icon: '▧' },
      { href: '/songs', label: 'Song library', icon: '♫' },
      { href: '/hymnals', label: 'Hymnals', icon: '♬' },
      { href: '/operator', label: 'Scriptures', icon: '▤' },
      { href: '/sermon-studio', label: 'Sermons', icon: '◉' },
      { href: '/media', label: 'Media library', icon: '▣' },
      { href: '/themes', label: 'Themes', icon: '◈' },
      { href: '/announcements', label: 'Announcements', icon: '◌' },
    ],
  },
  {
    label: 'Church management',
    items: [
      { href: '/dashboard', label: 'Church dashboard', icon: '⌂' },
      { href: '/members', label: 'Members', icon: '♧' },
      { href: '/attendance', label: 'Attendance', icon: '◷' },
      { href: '/events', label: 'Events', icon: '▦' },
      { href: '/giving', label: 'Giving', icon: '₦' },
      { href: '/finance', label: 'Finance', icon: '◫' },
      { href: '/discipleship-care', label: 'Discipleship & care', icon: '♡' },
      { href: '/discipleship-enrollments', label: 'Enrolments', icon: '↗' },
      { href: '/requests', label: 'Requests', icon: '?' },
      { href: '/communications', label: 'Communication Centre', icon: '!' },
    ],
  },
  {
    label: 'Operations',
    items: [
      { href: '/operations', label: 'Operations', icon: '⚙' },
      { href: '/audit', label: 'Audit history', icon: '⌁' },
      { href: '/admin', label: 'Church administration', icon: '◆' },
      { href: '/admin/access', label: 'Access control', icon: '⌘' },
    ],
  },
];

function workspaceDisplayLabel(item) {
  if (item.type === 'platform') return 'Platform · Shema Platform';
  if (item.type === 'personal_voice') return `Shema Voice · ${item.name}`;
  if (item.type === 'organisation') return `Organisation · ${item.name}`;
  if (item.type === 'church') return `Church · ${item.name}`;
  return `Branch · ${item.name}`;
}

const PLATFORM_NAV_GROUPS = [
  { label: 'Platform', items: [{ href: '/platform', label: 'Overview', icon: '◆' }] },
  { label: 'Tenant Management', collapsible: true, items: [
    { href: '/platform/organisations', label: 'Organisations', icon: '◇' },
    { href: '/platform/churches', label: 'Churches', icon: '♧' },
    { href: '/platform/branches', label: 'Branches', icon: '⌖' },
  ] },
  { label: 'Access control', collapsible: true, items: [
    { href: '/superadmin/access', label: 'Overview', icon: '◆' },
    { href: '/superadmin/access/administrators', label: 'Administrators & staff', icon: '♧' },
    { href: '/superadmin/access/roles', label: 'Roles & permissions', icon: '⌘' },
    { href: '/superadmin/access/permissions', label: 'Permission directory', icon: '≡' },
    { href: '/superadmin/access/assignments', label: 'Access assignments', icon: '↗' },
    { href: '/superadmin/access/audit', label: 'Access audit logs', icon: '⌁' },
  ] },
  { label: 'Analytics', collapsible: true, items: [
    { href: '/platform/analytics/mobile', label: 'Mobile analytics', icon: '◉' },
    { href: '/platform/analytics/subscriptions', label: 'Subscription analytics', icon: '$' },
    { href: '/platform/analytics/geography', label: 'Geographical analytics', icon: '⌖' },
    { href: '/platform/analytics/resources', label: 'Resource usage', icon: '▤' },
    { href: '/platform/analytics/modules', label: 'Module utilisation', icon: '▦' },
    { href: '/platform/analytics/desktop', label: 'Desktop analytics', icon: '▣' },
  ] },
  { label: 'Administration', items: [
    { href: '/superadmin/stripe', label: 'Subscription billing', icon: '$' },
    { href: '/platform/audit', label: 'Platform activity', icon: '⌁' },
  ] },
];

const VOICE_NAV_GROUPS = [NAV_GROUPS[0]];
const CHURCH_NAV_GROUPS = NAV_GROUPS.slice(1);
const ORGANISATION_NAV_GROUPS = [
  {
    label: 'Overview',
    items: [
      { href: '/organisation', label: 'Organisation dashboard', icon: '⌂' },
      { href: '/organisation/churches', label: 'Churches', icon: '♧' },
      { href: '/organisation/branches', label: 'Branches', icon: '⌘' },
    ],
  },
  {
    label: 'People and administration',
    items: [
      { href: '/members', label: 'Members', icon: '♧' },
      { href: '/admin/access/administrators', label: 'Users and administrators', icon: '♙' },
      { href: '/admin/access/roles', label: 'Roles and permissions', icon: '⌘' },
    ],
  },
  {
    label: 'Ministry oversight',
    items: [
      { href: '/community', label: 'Community', icon: '◎' },
      { href: '/attendance', label: 'Attendance', icon: '◷' },
      { href: '/events', label: 'Events', icon: '▦' },
      { href: '/requests', label: 'Requests', icon: '?' },
      { href: '/communications', label: 'Communication Centre', icon: '!' },
    ],
  },
  {
    label: 'Finance and reporting',
    items: [
      { href: '/giving', label: 'Giving overview', icon: '¤' },
      { href: '/finance', label: 'Finance', icon: '◫' },
    ],
  },
  {
    label: 'Community',
    collapsible: true,
    items: [
      { href: '/community', label: 'Community overview', icon: '◎' },
      { href: '/community?section=ministries', label: 'Ministries', icon: '✦' },
      { href: '/community?section=departments', label: 'Departments', icon: '▤' },
      { href: '/community?section=groups', label: 'Groups', icon: '◎' },
      { href: '/community?section=teams', label: 'Teams', icon: '♧' },
      { href: '/community?section=families', label: 'Families', icon: '⌂' },
      { href: '/community?section=leadership', label: 'Leadership', icon: '♙' },
    ],
  },
  {
    label: 'Configuration',
    items: [
      { href: '/organisation/settings', label: 'Organisation settings', icon: '⚙' },
      { href: '/audit', label: 'Audit history', icon: '⌁' },
    ],
  },
];

function ProductLauncher() {
  const navigate = useNavigate();
  const { activeWorkspace, workspaces = [] } = useAuth();
  const [open, setOpen] = useState(false);
  const hasVoiceWorkspace = workspaces.some((item) => item.type === 'personal_voice') || activeWorkspace?.type === 'personal_voice';
  const hasManagementWorkspace = workspaces.some((item) => ['organisation', 'church', 'branch'].includes(item.type)) || ['organisation', 'church', 'branch'].includes(activeWorkspace?.type);
  const products = [
    { name: 'Shema Voice', description: 'Songs, scriptures, media and service planning.', active: hasVoiceWorkspace, href: '/voice', fallback: '/setup' },
    { name: 'Church Management', description: 'Churches, branches, members and ministry operations.', active: hasManagementWorkspace, href: activeWorkspace?.type === 'organisation' ? '/organisation' : '/church', fallback: '/setup' },
  ];
  return <div className="relative"><button type="button" aria-label="Open Shema products" aria-expanded={open} onClick={() => setOpen((value) => !value)} className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#243444] text-[#8BD6E8] hover:border-[#8BD6E8]">⠿</button>{open && <div className="absolute right-0 top-12 z-50 w-80 rounded-xl border border-[#405064] bg-[#111A24] p-3 shadow-2xl"><p className="px-2 pb-2 text-[10px] uppercase tracking-[.18em] text-[#8391A1]">Shema products</p>{products.map((product) => <button type="button" key={product.name} onClick={() => { setOpen(false); navigate(product.active ? product.href : product.fallback); }} className="flex w-full items-start gap-3 rounded-lg px-2 py-3 text-left hover:bg-[#202E3D]"><span className="mt-0.5 text-[#83D6E8]">{product.name === 'Shema Voice' ? '♩' : '♧'}</span><span className="min-w-0 flex-1"><span className="block text-sm font-medium text-white">{product.name}</span><span className="mt-1 block text-xs leading-5 text-[#8194A7]">{product.description}</span></span><span className={`mt-1 text-[10px] ${product.active ? 'text-emerald-300' : 'text-amber-300'}`}>{product.active ? 'Active' : 'Set up'}</span></button>)}<div className="mt-2 border-t border-[#304050] pt-2"><button type="button" onClick={() => { setOpen(false); navigate('/setup'); }} className="w-full rounded-lg px-2 py-2 text-left text-xs text-[#B9C8D6] hover:bg-[#202E3D]">Manage products and workspaces →</button></div></div>}</div>;
}

function AppShell({ children }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { profile, church, activeWorkspace, workspaces, workspaceLoading, switchWorkspace, exitWorkspace, signOut } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [workspaceError, setWorkspaceError] = useState('');
  const isSuperAdmin = profile?.role === 'super_admin';
  const isPlatform = isSuperAdmin && (!activeWorkspace || activeWorkspace.type === 'platform');
  const navigationGroups = isPlatform
    ? PLATFORM_NAV_GROUPS
    : activeWorkspace?.type === 'personal_voice'
      ? VOICE_NAV_GROUPS
      : activeWorkspace?.type === 'organisation'
        ? ORGANISATION_NAV_GROUPS
        : CHURCH_NAV_GROUPS;
  const [expandedGroups, setExpandedGroups] = useState({ 'Shema Voice': true, 'Church management': true, 'Operations': true, 'Access control': pathname.startsWith('/superadmin/access') || pathname.startsWith('/admin/access'), 'Tenant Management': pathname.startsWith('/platform/organisations') || pathname.startsWith('/platform/churches') || pathname.startsWith('/platform/branches'), Analytics: pathname.startsWith('/platform/analytics') });
  const currentItem = navigationGroups.flatMap(group => group.items).sort((left, right) => right.href.length - left.href.length).find(item => pathname === item.href || pathname.startsWith(`${item.href}/`));
  const routeMode = pathname.endsWith('/create') ? 'Create' : pathname.endsWith('/edit') ? 'Edit' : '';
  const title = routeMode ? `${routeMode} ${currentItem?.label?.replace(/s$/, '') || 'record'}` : (currentItem?.label || (isPlatform ? 'Platform administration' : 'Church workspace'));
  const contextLabel = activeWorkspace?.name || church?.name || (isPlatform ? 'Shema Platform' : 'Shema workspace');
  const authorisedBranches = !isPlatform && activeWorkspace?.church_id ? workspaces.filter(item => item.type === 'branch' && item.church_id === activeWorkspace.church_id) : [];
  const parentOrganisation = activeWorkspace?.organisation_id ? workspaces.find(item => item.type === 'organisation' && item.organisation_id === activeWorkspace.organisation_id) : null;
  const parentChurch = activeWorkspace?.church_id ? workspaces.find(item => item.type === 'church' && item.church_id === activeWorkspace.church_id) : null;
  const visibleGroups = navigationGroups.map(group => ({
    ...group,
    items: group.items.filter(item => item.href !== '/admin' || ['super_admin', 'org_admin', 'church_admin'].includes(profile?.role)),
  })).filter(group => group.items.length);

  async function changeWorkspace(event) {
    const workspaceId = event.target.value;
    setWorkspaceError('');
    const result = await switchWorkspace(workspaceId);
    if (result.error) { setWorkspaceError(result.error.message); return; }
    const next = result.data?.active;
    if (next?.type === 'platform') navigate('/platform');
    else if (next?.type === 'organisation') navigate('/organisation');
    else if (next?.type === 'church') navigate('/church');
    else if (next?.type === 'branch') navigate('/branch');
    else if (next?.type === 'personal_voice') navigate('/voice');
  }

  async function changeBranch(event) {
    const workspaceId = event.target.value === 'all' ? `church:${activeWorkspace.church_id}` : event.target.value;
    setWorkspaceError('');
    const result = await switchWorkspace(workspaceId);
    if (result.error) setWorkspaceError(result.error.message);
  }

  async function leaveTenantWorkspace() {
    const result = await exitWorkspace();
    if (!result.error) navigate('/platform');
  }

  async function openParentWorkspace(item) {
    if (!item || workspaceLoading) return;
    setWorkspaceError('');
    const result = await switchWorkspace(item.id);
    if (result.error) { setWorkspaceError(result.error.message); return; }
    if (item.type === 'organisation') navigate('/organisation');
    else if (item.type === 'church') navigate('/church');
  }

  return (
    <div className="shema-app-shell min-h-screen bg-[#151922] text-[#F3F5F8]" data-workspace-type={activeWorkspace?.type || ''}>
      {mobileOpen && <button aria-label="Close navigation" onClick={() => setMobileOpen(false)} className="fixed inset-0 z-40 bg-black/60 lg:hidden" />}
      <header className="sticky top-0 z-50 flex h-16 items-center border-b border-[#39424F] bg-[#171C25]/95 backdrop-blur">
        <div className="flex h-full w-64 shrink-0 items-center gap-3 border-r border-[#39424F] px-5">
          <ShemaBrand size="sm" />
          <div className="min-w-0 border-l border-[#39424F] pl-3">
            <p className="truncate font-sans text-[10px] uppercase tracking-[0.2em] text-[#A3AFBF]">{isPlatform ? 'Platform' : 'Workspace'}</p>
          </div>
        </div>
          <div className="flex min-w-0 flex-1 items-center gap-3 px-4 lg:px-7">
          <button aria-label="Open navigation" onClick={() => setMobileOpen(true)} className="rounded-lg border border-[#243444] px-3 py-2 text-[#c8b89a] hover:text-[#f5ead6] lg:hidden">☰</button>
          <div className="min-w-0"><p className="font-serif text-lg text-[#F3F5F8]">{title}</p>{contextLabel !== title && <p className="truncate font-sans text-xs text-[#A3AFBF]">{contextLabel}</p>}</div>
          <div className="ml-auto flex items-center gap-2">
            {!isPlatform && <ProductLauncher />}
            {isSuperAdmin && !isPlatform && <button onClick={leaveTenantWorkspace} className="hidden rounded-lg border border-[#8b6d1d] px-3 py-2 font-sans text-xs text-[#d4af37] hover:bg-[#2a2412] sm:block">Exit tenant</button>}
            {!isPlatform && <Link to="/notifications" aria-label="Personal notifications" className="rounded-lg border border-[#243444] px-3 py-2 font-sans text-sm text-[#c8b89a] hover:border-[#d4af37] hover:text-[#f5ead6]">!</Link>}
            <span className="hidden rounded-lg border border-[#243444] px-3 py-2 font-sans text-xs text-[#9aabbc] sm:block">{profile?.full_name || profile?.email || 'Account'}</span>
          </div>
        </div>
      </header>
      <aside className={`fixed inset-y-0 left-0 top-16 z-40 flex w-64 flex-col border-r border-[#39424F] bg-[#171C25] transition-transform duration-200 ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}>
        <nav className="flex-1 overflow-y-auto px-3 py-4">
          {!isPlatform && <div className="mb-5 rounded-xl border border-[#39424F] bg-[#1D222C] p-3">
            <p className="mb-2 font-sans text-[10px] uppercase tracking-[0.2em] text-[#A3AFBF]">Workspace</p>
            <WorkspaceSwitcher />
          </div>}
          {visibleGroups.map(group => (
            <div key={group.label} className="mb-5">
              {group.collapsible ? <button onClick={() => setExpandedGroups(previous => ({ ...previous, [group.label]: !previous[group.label] }))} className="flex w-full items-center justify-between px-3 pb-2 text-left font-sans text-[10px] uppercase tracking-[0.2em] text-[#5f7285]"><span>{group.label}</span><span>{expandedGroups[group.label] ? '⌃' : '⌄'}</span></button> : <p className="px-3 pb-2 font-sans text-[10px] uppercase tracking-[0.2em] text-[#5f7285]">{group.label}</p>}
              {(!group.collapsible || expandedGroups[group.label]) && <div className="space-y-1">
                {group.items.map(item => {
                  const active = pathname === item.href || (pathname.startsWith(`${item.href}/`) && !navigationGroups.flatMap(group => group.items).some(other => other.href !== item.href && other.href.length > item.href.length && (pathname === other.href || pathname.startsWith(`${other.href}/`))));
                  return <Link key={`${item.href}-${item.label}`} to={item.href} onClick={() => setMobileOpen(false)} className={`flex items-center gap-3 rounded-lg px-3 py-2.5 font-sans text-sm transition-colors ${active ? 'bg-[#8BD6E8] text-[#151922] font-semibold' : 'text-[#A3AFBF] hover:bg-[#262D37] hover:text-[#F3F5F8]'}`}><span className="w-5 text-center text-base" aria-hidden="true">{item.icon}</span><span>{item.label}</span></Link>;
                })}
              </div>}
            </div>
          ))}
        </nav>
        <div className="border-t border-[#39424F] p-3"><button onClick={signOut} className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left font-sans text-sm text-[#A3AFBF] hover:bg-red-950/40 hover:text-red-200"><span className="w-5 text-center">↪</span>Sign out</button></div>
      </aside>
      <div className="lg:pl-64">
        {!isPlatform && activeWorkspace?.access_mode === 'elevated' && <div className="border-b border-[#8b6d1d]/50 bg-[#2b2410] px-4 py-3 lg:px-7"><div className="flex flex-wrap items-center gap-3"><div className="mr-auto min-w-0"><p className="truncate text-sm font-semibold text-[#f5ead6]">Elevated platform support session</p><p className="truncate text-xs text-[#c8b89a]">You are inspecting {activeWorkspace.church_name || activeWorkspace.name}{activeWorkspace.organisation_name ? ` · ${activeWorkspace.organisation_name}` : ''}{activeWorkspace.session_expires_at ? ` · expires ${activeWorkspace.session_expires_at}` : ''}</p></div>{workspaceError && <span className="w-full text-xs text-red-200">{workspaceError}</span>}<button onClick={leaveTenantWorkspace} className="rounded-lg border border-[#8b6d1d] px-3 py-2 text-xs font-semibold text-[#d4af37] hover:bg-[#3a2f13]">Exit support</button></div></div>}
        {!isPlatform && activeWorkspace && <div className="border-b border-[#243444] bg-[#101A25] px-4 py-2.5 lg:px-7"><div className="flex flex-wrap items-center gap-2 text-xs text-[#8FA0B1]"><span className="uppercase tracking-[.16em] text-[#62778B]">Location</span>{parentOrganisation && <><button type="button" onClick={() => openParentWorkspace(parentOrganisation)} className="text-[#8BD6E8] hover:underline">{parentOrganisation.name}</button><span>/</span></>}{parentChurch && <><button type="button" onClick={() => openParentWorkspace(parentChurch)} className="text-[#8BD6E8] hover:underline">{parentChurch.name}</button><span>/</span></>}<span className="text-[#DCE6EE]">{activeWorkspace.name || contextLabel}</span>{activeWorkspace.type === 'branch' && <span className="rounded-full border border-[#38576A] px-2 py-0.5 text-[10px] uppercase tracking-wider text-[#9FDCEB]">Branch scope</span>}{workspaceError && <span className="text-red-200">{workspaceError}</span>}</div></div>}
         <main className="shema-app-content min-h-[calc(100vh-4rem)] min-w-0 overflow-x-hidden">{children}</main>
      </div>
    </div>
  );
}

function ProtectedRoute({ children, shell = true }) {
  const { session, profile, activeWorkspace, loading, isLocalMode } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0d1b2a] flex flex-col items-center justify-center gap-3">
        <ShemaBrand size="md" />
        <span className="text-[#8BD6E8] font-serif text-xl animate-pulse">Loading…</span>
      </div>
    );
  }

  if (!session) return <Navigate to="/login" replace />;

  // Platform owners never go through church onboarding.
  if (profile?.role === 'super_admin' && location.pathname === '/setup') {
    return <Navigate to="/platform" replace />;
  }

  // Local mode has church_id = 'local' — skip setup redirect
  const personalVoicePath = location.pathname === '/voice' || location.pathname.startsWith('/voice/') || [
    '/operator', '/songs', '/media', '/archive', '/announcements', '/event-program', '/service-planner', '/service-scheduler', '/service-templates', '/sermon-studio',
  ].some((path) => location.pathname === path || location.pathname.startsWith(`${path}/`));
  const personalVoiceReady = activeWorkspace?.type === 'personal_voice';
  if (!isLocalMode && profile && !profile.church_id && !profile.org_id && profile.role !== 'super_admin' && location.pathname !== '/setup' && !(personalVoicePath && personalVoiceReady)) {
    return <Navigate to="/setup" replace />;
  }

  return shell ? <AppShell>{children}</AppShell> : children;
}

function SuperAdminRoute({ children }) {
  const { session, profile, loading } = useAuth();
  const { pathname } = useLocation();
  if (loading) return <div className="min-h-screen bg-[#0d1b2a] flex flex-col items-center justify-center gap-3"><ShemaBrand size="md" /><span className="text-[#8BD6E8] font-serif text-xl animate-pulse">Loading…</span></div>;
  if (!session) return <Navigate to="/login" replace />;
  if (profile?.role !== 'super_admin' && pathname.startsWith('/superadmin/access')) return <Navigate to={pathname.replace('/superadmin/access', '/admin/access')} replace />;
  if (profile?.role !== 'super_admin') return <Navigate to="/dashboard" replace />;
  return children;
}

function AccessManagerRoute({ children }) {
  const { profile, activeWorkspace, loading } = useAuth();
  if (loading) return null;
  if (!['super_admin', 'org_admin', 'church_admin', 'branch_admin'].includes(profile?.role) && activeWorkspace?.type !== 'organisation') return <Navigate to="/dashboard" replace />;
  return children;
}

function WorkspaceRoute({ kind, children }) {
  const { activeWorkspace, workspaceLoading, isLocalMode } = useAuth();
  if (workspaceLoading && !isLocalMode) return <div className="min-h-screen bg-[#0d1b2a] flex items-center justify-center text-[#8BD6E8]">Loading workspace…</div>;
  const matches = kind === 'organisation'
    ? activeWorkspace?.type === 'organisation'
    : kind === 'voice'
      ? activeWorkspace?.type === 'personal_voice'
      : ['church', 'branch'].includes(activeWorkspace?.type);
  if (matches || isLocalMode) return children;
  if (activeWorkspace?.type === 'organisation') return <Navigate to="/organisation" replace />;
  if (activeWorkspace?.type === 'personal_voice') return <Navigate to="/voice" replace />;
  return <Navigate to="/church" replace />;
}

function AppRoutes() {
  return (
    <Routes>
      {/* Public */}
      <Route path="/login"             element={<LoginPage />} />
      <Route path="/signup"            element={<SignupWizardPage />} />
      <Route path="/forgot-password"  element={<ForgotPasswordPage />} />
      <Route path="/reset-password"   element={<ResetPasswordPage />} />
      <Route path="/verify-email"     element={<VerifyEmailPage />} />
      <Route path="/c/:slug"           element={<CongregationPage />} />
      <Route path="/projection/:id"    element={<ProjectionPage />} />

      {/* Protected */}
      <Route path="/setup"    element={<ProtectedRoute shell={false}><SetupPage /></ProtectedRoute>} />
      <Route path="/operator" element={<ProtectedRoute shell={false}><WorkspaceRoute kind="voice"><OperatorPage /></WorkspaceRoute></ProtectedRoute>} />
      <Route path="/voice-v2" element={<ProtectedRoute shell={false}><WorkspaceRoute kind="voice"><VoiceDashboardPage /></WorkspaceRoute></ProtectedRoute>} />
      <Route path="/voice" element={<ProtectedRoute shell={false}><WorkspaceRoute kind="voice"><VoiceDashboardPage /></WorkspaceRoute></ProtectedRoute>} />
      <Route path="/voice/dashboard" element={<ProtectedRoute shell={false}><WorkspaceRoute kind="voice"><VoiceDashboardPage /></WorkspaceRoute></ProtectedRoute>} />
      <Route path="/voice/diagnostics" element={<ProtectedRoute shell={false}><WorkspaceRoute kind="voice"><VoiceEngineDiagnosticsPage /></WorkspaceRoute></ProtectedRoute>} />
      <Route path="/voice/settings" element={<ProtectedRoute shell={false}><WorkspaceRoute kind="voice"><VoiceRecognitionSettingsPage /></WorkspaceRoute></ProtectedRoute>} />
      <Route path="/voice/live" element={<ProtectedRoute shell={false}><WorkspaceRoute kind="voice"><OperatorPage /></WorkspaceRoute></ProtectedRoute>} />
      <Route path="/service-planner" element={<ProtectedRoute><WorkspaceRoute kind="voice"><ServicePlannerPage /></WorkspaceRoute></ProtectedRoute>} />
      <Route path="/service-scheduler" element={<ProtectedRoute><WorkspaceRoute kind="voice"><ServiceSchedulerPage /></WorkspaceRoute></ProtectedRoute>} />
      <Route path="/service-templates" element={<ProtectedRoute><WorkspaceRoute kind="voice"><ServiceTemplatesPage /></WorkspaceRoute></ProtectedRoute>} />
      <Route path="/admin"    element={<ProtectedRoute><AdminPage /></ProtectedRoute>} />
      <Route path="/archive"  element={<ProtectedRoute><ArchivePage /></ProtectedRoute>} />
      <Route path="/songs"    element={<ProtectedRoute><SongsPage /></ProtectedRoute>} />
      <Route path="/hymnals"  element={<ProtectedRoute><HymnalsPage /></ProtectedRoute>} />
      <Route path="/media"    element={<ProtectedRoute><MediaLibraryPage /></ProtectedRoute>} />
      <Route path="/themes"   element={<ProtectedRoute><ThemesPage /></ProtectedRoute>} />
      <Route path="/members"  element={<ProtectedRoute><MembersPage /></ProtectedRoute>} />
      <Route path="/community" element={<ProtectedRoute><CommunityPage /></ProtectedRoute>} />
      <Route path="/attendance" element={<ProtectedRoute><AttendancePage /></ProtectedRoute>} />
      <Route path="/discipleship-care" element={<ProtectedRoute><DiscipleshipCarePage /></ProtectedRoute>} />
      <Route path="/discipleship-enrollments" element={<ProtectedRoute><DiscipleshipEnrollmentPage /></ProtectedRoute>} />
      <Route path="/event-program" element={<ProtectedRoute><EventProgramPage /></ProtectedRoute>} />
      <Route path="/event-registrations" element={<ProtectedRoute><EventRegistrationsPage /></ProtectedRoute>} />
      <Route path="/notifications" element={<ProtectedRoute><NotificationsPage /></ProtectedRoute>} />
      <Route path="/communications" element={<ProtectedRoute><CommunicationCentrePage /></ProtectedRoute>} />
      <Route path="/notification-preferences" element={<ProtectedRoute><NotificationPreferencesPage /></ProtectedRoute>} />
      <Route path="/giving" element={<ProtectedRoute><GivingPage /></ProtectedRoute>} />
      <Route path="/superadmin/stripe" element={<ProtectedRoute><SuperAdminRoute><StripeSettingsPage /></SuperAdminRoute></ProtectedRoute>} />
      <Route path="/finance" element={<ProtectedRoute><FinancePage /></ProtectedRoute>} />
      <Route path="/requests" element={<ProtectedRoute><RequestsPage /></ProtectedRoute>} />
      <Route path="/operations" element={<ProtectedRoute><OperationsPage /></ProtectedRoute>} />
      <Route path="/audit" element={<ProtectedRoute><AuditLogPage /></ProtectedRoute>} />
      <Route path="/events"   element={<ProtectedRoute><EventsPage /></ProtectedRoute>} />
      <Route path="/announcements" element={<ProtectedRoute><AnnouncementsPage /></ProtectedRoute>} />
      <Route path="/sermon-review" element={<ProtectedRoute><SermonReviewPage /></ProtectedRoute>} />
      <Route path="/sermon-studio" element={<ProtectedRoute><SermonStudioPage /></ProtectedRoute>} />
      <Route path="/dashboard" element={<ProtectedRoute><WorkspaceRoute kind="church"><DashboardPage /></WorkspaceRoute></ProtectedRoute>} />
      <Route path="/platform" element={<ProtectedRoute><SuperAdminRoute><PlatformDashboardPage /></SuperAdminRoute></ProtectedRoute>} />
      <Route path="/platform/audit" element={<ProtectedRoute><SuperAdminRoute><PlatformAuditPage /></SuperAdminRoute></ProtectedRoute>} />
      <Route path="/platform/analytics/mobile" element={<ProtectedRoute><SuperAdminRoute><MobileAnalyticsPage /></SuperAdminRoute></ProtectedRoute>} />
      <Route path="/platform/analytics/subscriptions" element={<ProtectedRoute><SuperAdminRoute><SubscriptionAnalyticsPage /></SuperAdminRoute></ProtectedRoute>} />
      <Route path="/platform/analytics/geography" element={<ProtectedRoute><SuperAdminRoute><GeographyAnalyticsPage /></SuperAdminRoute></ProtectedRoute>} />
      <Route path="/platform/analytics/resources" element={<ProtectedRoute><SuperAdminRoute><ResourceAnalyticsPage /></SuperAdminRoute></ProtectedRoute>} />
      <Route path="/platform/analytics/modules" element={<ProtectedRoute><SuperAdminRoute><ModuleAnalyticsPage /></SuperAdminRoute></ProtectedRoute>} />
      <Route path="/platform/analytics/desktop" element={<ProtectedRoute><SuperAdminRoute><DesktopAnalyticsPage /></SuperAdminRoute></ProtectedRoute>} />
      <Route path="/platform/organisations" element={<ProtectedRoute><SuperAdminRoute><OrganisationsDirectoryPage /></SuperAdminRoute></ProtectedRoute>} />
      <Route path="/platform/organisations/create" element={<ProtectedRoute><SuperAdminRoute><OrganisationFormPage /></SuperAdminRoute></ProtectedRoute>} />
      <Route path="/platform/organisations/:organisationId/edit" element={<ProtectedRoute><SuperAdminRoute><OrganisationFormPage /></SuperAdminRoute></ProtectedRoute>} />
      <Route path="/platform/organisations/:organisationId" element={<ProtectedRoute><SuperAdminRoute><OrganisationDetailsPage /></SuperAdminRoute></ProtectedRoute>} />
      <Route path="/platform/churches" element={<ProtectedRoute><SuperAdminRoute><ChurchesDirectoryPage /></SuperAdminRoute></ProtectedRoute>} />
      <Route path="/platform/churches/create" element={<ProtectedRoute><SuperAdminRoute><ChurchFormPage /></SuperAdminRoute></ProtectedRoute>} />
      <Route path="/platform/churches/:churchId/edit" element={<ProtectedRoute><SuperAdminRoute><ChurchFormPage /></SuperAdminRoute></ProtectedRoute>} />
      <Route path="/platform/churches/:churchId/subscription" element={<ProtectedRoute><SuperAdminRoute><ChurchSubscriptionPage /></SuperAdminRoute></ProtectedRoute>} />
      <Route path="/platform/churches/:churchId" element={<ProtectedRoute><SuperAdminRoute><ChurchDetailsPage /></SuperAdminRoute></ProtectedRoute>} />
      <Route path="/platform/branches" element={<ProtectedRoute><SuperAdminRoute><BranchesDirectoryPage /></SuperAdminRoute></ProtectedRoute>} />
      <Route path="/platform/branches/create" element={<ProtectedRoute><SuperAdminRoute><BranchFormPage /></SuperAdminRoute></ProtectedRoute>} />
      <Route path="/platform/branches/:branchId/edit" element={<ProtectedRoute><SuperAdminRoute><BranchFormPage /></SuperAdminRoute></ProtectedRoute>} />
      <Route path="/platform/branches/:branchId" element={<ProtectedRoute><SuperAdminRoute><BranchDetailsPage /></SuperAdminRoute></ProtectedRoute>} />
      <Route path="/organisation" element={<ProtectedRoute><WorkspaceRoute kind="organisation"><OrganisationDashboardPage /></WorkspaceRoute></ProtectedRoute>} />
      <Route path="/organisation/churches" element={<ProtectedRoute><WorkspaceRoute kind="organisation"><OrganisationChurchesPage /></WorkspaceRoute></ProtectedRoute>} />
      <Route path="/organisation/churches/:churchId" element={<ProtectedRoute><WorkspaceRoute kind="organisation"><OrganisationChurchDetailsPage /></WorkspaceRoute></ProtectedRoute>} />
      <Route path="/organisation/branches" element={<ProtectedRoute><WorkspaceRoute kind="organisation"><OrganisationBranchesPage /></WorkspaceRoute></ProtectedRoute>} />
      <Route path="/organisation/settings" element={<ProtectedRoute><WorkspaceRoute kind="organisation"><OrganisationSettingsPage /></WorkspaceRoute></ProtectedRoute>} />
      <Route path="/church" element={<ProtectedRoute><WorkspaceRoute kind="church"><DashboardPage /></WorkspaceRoute></ProtectedRoute>} />
      <Route path="/branch" element={<ProtectedRoute><WorkspaceRoute kind="church"><DashboardPage /></WorkspaceRoute></ProtectedRoute>} />
      <Route path="/superadmin" element={<ProtectedRoute><SuperAdminRoute><Navigate to="/platform" replace /></SuperAdminRoute></ProtectedRoute>} />
      <Route path="/superadmin/access" element={<ProtectedRoute><SuperAdminRoute><AccessControlOverviewPage /></SuperAdminRoute></ProtectedRoute>} />
      <Route path="/superadmin/access/administrators" element={<ProtectedRoute><SuperAdminRoute><AdministratorsPage /></SuperAdminRoute></ProtectedRoute>} />
      <Route path="/superadmin/access/administrators/new" element={<ProtectedRoute><SuperAdminRoute><AdministratorCreatePage /></SuperAdminRoute></ProtectedRoute>} />
      <Route path="/superadmin/access/administrators/:userId" element={<ProtectedRoute><SuperAdminRoute><AdministratorDetailsPage /></SuperAdminRoute></ProtectedRoute>} />
      <Route path="/superadmin/access/roles" element={<ProtectedRoute><SuperAdminRoute><RolesPage /></SuperAdminRoute></ProtectedRoute>} />
      <Route path="/superadmin/access/permissions" element={<ProtectedRoute><SuperAdminRoute><PermissionDirectoryPage /></SuperAdminRoute></ProtectedRoute>} />
      <Route path="/superadmin/access/assignments" element={<ProtectedRoute><SuperAdminRoute><AssignmentsPage /></SuperAdminRoute></ProtectedRoute>} />
      <Route path="/superadmin/access/audit" element={<ProtectedRoute><SuperAdminRoute><AccessAuditPage /></SuperAdminRoute></ProtectedRoute>} />
      <Route path="/admin/access" element={<ProtectedRoute><AccessManagerRoute><AccessControlOverviewPage /></AccessManagerRoute></ProtectedRoute>} />
      <Route path="/admin/access/administrators" element={<ProtectedRoute><AccessManagerRoute><AdministratorsPage /></AccessManagerRoute></ProtectedRoute>} />
      <Route path="/admin/access/administrators/new" element={<ProtectedRoute><AccessManagerRoute><AdministratorCreatePage /></AccessManagerRoute></ProtectedRoute>} />
      <Route path="/admin/access/administrators/:userId" element={<ProtectedRoute><AccessManagerRoute><AdministratorDetailsPage /></AccessManagerRoute></ProtectedRoute>} />
      <Route path="/admin/access/roles" element={<ProtectedRoute><AccessManagerRoute><RolesPage /></AccessManagerRoute></ProtectedRoute>} />
      <Route path="/admin/access/permissions" element={<ProtectedRoute><AccessManagerRoute><PermissionDirectoryPage /></AccessManagerRoute></ProtectedRoute>} />
      <Route path="/admin/access/assignments" element={<ProtectedRoute><AccessManagerRoute><AssignmentsPage /></AccessManagerRoute></ProtectedRoute>} />
      <Route path="/admin/access/audit" element={<ProtectedRoute><AccessManagerRoute><AccessAuditPage /></AccessManagerRoute></ProtectedRoute>} />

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
