import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import ShemaBrand from '../components/ShemaBrand';

const CARD = 'rounded-2xl border border-[#1e3050] bg-[#0d1b2a] p-5';

function MetricCard({ label, value, detail }) {
  return <div className={CARD}><p className="text-[10px] uppercase tracking-[0.18em] text-[#718397]">{label}</p><p className="mt-3 text-3xl font-semibold text-[#83D6E7]">{Number(value || 0).toLocaleString()}</p><p className="mt-1 text-xs text-[#718397]">{detail}</p></div>;
}

function TrendCard({ title, description, items = [], accent = '#83D6E7' }) {
  const max = Math.max(1, ...items.map(item => Number(item.total || 0)));
  return <div className={CARD}><div className="flex items-start gap-3"><div className="mr-auto"><h2 className="text-lg font-semibold text-[#f5ead6]">{title}</h2><p className="mt-1 text-xs text-[#718397]">{description}</p></div><span className="rounded-full border border-[#304560] px-2 py-1 text-[10px] uppercase tracking-wider text-[#9badbf]">6 months</span></div><div className="mt-6 flex h-36 items-end gap-2 border-b border-[#243444] pb-1">{items.length ? items.map(item => <div key={item.period} className="flex min-w-0 flex-1 flex-col items-center gap-2"><div className="w-full rounded-t-md transition-opacity hover:opacity-80" style={{ height: `${Math.max(8, (Number(item.total || 0) / max) * 100)}%`, backgroundColor: accent }} title={`${item.period}: ${item.total}`} /><span className="max-w-full truncate text-[9px] text-[#718397]">{String(item.period || '').slice(5, 7) || '—'}</span></div>) : <p className="w-full self-center text-center text-sm text-[#718397]">No activity recorded yet.</p>}</div></div>;
}

function QuickLink({ to, label, detail, icon }) {
  return <Link to={to} className="rounded-xl border border-[#243444] bg-[#0a1622] p-4 transition hover:border-[#83D6E7] hover:bg-[#12273a]"><span className="text-xl text-[#83D6E7]">{icon}</span><p className="mt-3 text-sm font-semibold text-[#f5ead6]">{label}</p><p className="mt-1 text-xs leading-5 text-[#718397]">{detail}</p></Link>;
}

function VoiceQuickLink({ workspaces, switchWorkspace }) {
  const navigate = useNavigate();
  const [opening, setOpening] = useState(false);
  const [message, setMessage] = useState('');

  async function openVoice() {
    setOpening(true);
    setMessage('');
    const voiceWorkspace = workspaces.find((workspace) => workspace.type === 'personal_voice');
    if (!voiceWorkspace) {
      setOpening(false);
      navigate('/setup');
      return;
    }
    const result = await switchWorkspace(voiceWorkspace.id);
    if (result.error) {
      setMessage(result.error.message || 'Unable to open Shema Voice.');
      setOpening(false);
      return;
    }
    navigate('/voice');
  }

  return <button type="button" onClick={openVoice} disabled={opening} className="rounded-xl border border-[#243444] bg-[#0a1622] p-4 text-left transition hover:border-[#83D6E7] hover:bg-[#12273a] disabled:cursor-wait disabled:opacity-70"><span className="text-xl text-[#83D6E7]">✦</span><p className="mt-3 text-sm font-semibold text-[#f5ead6]">Shema Voice</p><p className="mt-1 text-xs leading-5 text-[#718397]">Open scripture detection, songs and live presentation</p>{message && <span className="mt-2 block text-[11px] text-red-300">{message}</span>}</button>;
}

export default function DashboardPage() {
  const { activeWorkspace, workspaces = [], switchWorkspace, isLocalMode } = useAuth();
  const [data, setData] = useState(null); const [loading, setLoading] = useState(true); const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    async function load() {
      setLoading(true); setError('');
      if (isLocalMode) { if (alive) setLoading(false); return; }
      if (!activeWorkspace?.church_id || !['church', 'branch'].includes(activeWorkspace.type)) { if (alive) { setData(null); setLoading(false); } return; }
      const result = await supabase.workspace.dashboard();
      if (!alive) return;
      if (result.error) { setError(result.error.message); setData(null); } else setData(result.data);
      setLoading(false);
    }
    load(); return () => { alive = false; };
  }, [activeWorkspace?.id, activeWorkspace?.church_id, isLocalMode]);

  const metrics = data?.metrics || {}; const context = data?.context; const activity = data?.recent_activity || [];
  const authorisedBranches = activeWorkspace?.church_id ? workspaces.filter((item) => item.type === 'branch' && item.church_id === activeWorkspace.church_id) : [];
  async function changeScope(event) {
    const workspaceId = event.target.value;
    if (!workspaceId) return;
    await switchWorkspace(workspaceId);
  }
  const metricCards = useMemo(() => [
    ['Total members', metrics.total_members, 'All members in the selected scope'],
    ['Active members', metrics.active_members, 'Current active membership'],
    ['Pending applications', metrics.pending_applications, 'Membership applications awaiting review'],
    ['Active branches', metrics.active_branches, 'Branches in the selected scope'],
    ['Administrators', metrics.administrators, 'Church administrative accounts'],
    ['Attendance · 30 days', metrics.attendance_30d, 'Recorded attendance entries'],
    ['Published sermons', metrics.published_sermons, 'Approved content available'],
    ['Awaiting sermon review', metrics.sermons_awaiting_review, 'Sermons requiring review'],
    ['Upcoming events', metrics.upcoming_events, 'Scheduled future programmes'],
    ['Mobile accounts', metrics.mobile_accounts, 'Active member accounts'],
    ['Announcements', metrics.announcements, 'Currently published notices'],
    ['Pending requests', metrics.pending_requests, 'Requests requiring attention'],
  ], [metrics]);

  if (loading) return <div className="flex min-h-[calc(100vh-4rem)] flex-col items-center justify-center gap-3 bg-[#0a1520]"><ShemaBrand size="md" /><span className="text-xl font-serif text-[#8BD6E8] animate-pulse">Loading church workspace…</span></div>;
  if (isLocalMode) return <div className="p-6 lg:p-8"><div className={`${CARD} mx-auto max-w-3xl`}><h1 className="text-2xl font-semibold text-[#f5ead6]">Offline workspace</h1><p className="mt-3 text-sm leading-6 text-[#c8b89a]">The offline Bible Voice workspace is available, but cloud church-management statistics require an online administrator session.</p></div></div>;
  if (!activeWorkspace?.church_id) return <div className="p-6 lg:p-8"><div className={`${CARD} mx-auto max-w-3xl`}><h1 className="text-2xl font-semibold text-[#f5ead6]">No church workspace selected</h1><p className="mt-3 text-sm leading-6 text-[#c8b89a]">Choose a church from the workspace selector before opening the church dashboard.</p><Link className="mt-5 inline-flex rounded-lg bg-[#d4af37] px-4 py-2.5 text-sm font-semibold text-[#07111b]" to="/platform">Return to platform</Link></div></div>;
  if (error) return <div className="p-6 lg:p-8"><div className="rounded-2xl border border-red-900 bg-red-950/50 p-5 text-red-100"><h1 className="text-xl font-semibold">Church dashboard could not be loaded</h1><p className="mt-2 text-sm">{error}</p><p className="mt-3 text-xs text-red-200/80">The application did not fall back to a generic dashboard, because that could show the wrong tenant.</p></div></div>;

  return <div className="mx-auto max-w-[1700px] space-y-7 p-6 lg:p-8"><div className="flex flex-wrap items-end gap-4"><div className="mr-auto"><p className="text-[10px] uppercase tracking-[0.24em] text-[#83D6E7]">Church workspace</p><h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#F3F5F8]">{context?.church?.name || activeWorkspace.name}</h1><p className="mt-1 text-sm text-[#7f91a3]">{context?.church?.organisation_name || activeWorkspace.organisation_name || 'Church operations'} · {activeWorkspace.type === 'branch' ? activeWorkspace.name : 'All authorised branches'}</p></div>{authorisedBranches.length > 0 && <label className="rounded-xl border border-[#304A60] bg-[#102231] px-4 py-3 text-left"><span className="block text-[10px] uppercase tracking-wider text-[#83D6E7]">Dashboard scope</span><select aria-label="Dashboard branch scope" value={activeWorkspace.type === 'branch' ? activeWorkspace.id : `church:${activeWorkspace.church_id}`} onChange={changeScope} className="mt-1 min-w-48 bg-transparent text-sm text-[#F3F5F8] outline-none"><option value={`church:${activeWorkspace.church_id}`}>All authorised branches</option>{authorisedBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label>}<div className="rounded-xl border border-[#304A60] bg-[#102231] px-4 py-3 text-right"><p className="text-[10px] uppercase tracking-wider text-[#83D6E7]">Access mode</p><p className="mt-1 text-sm font-semibold text-[#F3F5F8]">{context?.access_mode === 'elevated' ? 'Platform support' : context?.access_mode === 'read_only' ? 'Read-only access' : 'Standard operations'}</p><p className="mt-1 text-xs text-[#9FB2C2]">Verified church: {context?.church_id}</p></div></div><section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">{metricCards.map(([label, value, detail]) => <MetricCard key={label} label={label} value={value} detail={detail} />)}</section><section className="grid gap-6 lg:grid-cols-3"><TrendCard title="Membership growth" description="New member records by month" items={data?.trends?.membership} /><TrendCard title="Attendance activity" description="Recorded attendance entries by month" items={data?.trends?.attendance} accent="#42c8d6" /><TrendCard title="Sermon activity" description="Sermon records by month" items={data?.trends?.sermons} accent="#9d7cff" /></section><section className="grid gap-6 lg:grid-cols-[1.3fr_1fr]"><div className={CARD}><h2 className="text-lg font-semibold text-[#f5ead6]">Church operations</h2><p className="mt-1 text-xs text-[#718397]">Open the operational module for this same verified church context.</p><div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><VoiceQuickLink workspaces={workspaces} switchWorkspace={switchWorkspace} /><QuickLink to="/sermon-studio" label="Sermon studio" detail="Record and process sermons" icon="◉" /><QuickLink to="/members" label="Members" detail="Manage membership lifecycle" icon="♧" /><QuickLink to="/attendance" label="Attendance" detail="Review attendance records" icon="◷" /><QuickLink to="/events" label="Events" detail="Manage programmes and registration" icon="▦" /><QuickLink to="/finance" label="Finance" detail="Open finance and giving" icon="◫" /></div></div><div className={CARD}><div className="flex items-center gap-3"><h2 className="mr-auto text-lg font-semibold text-[#f5ead6]">Recent activity</h2><Link to="/audit" className="text-xs text-[#83D6E7] hover:underline">View audit</Link></div><div className="mt-5 space-y-3">{activity.length ? activity.map(item => <div key={item.id} className="border-b border-[#1e3050] pb-3"><p className="text-sm text-[#f5ead6]">{item.action}</p><p className="mt-1 text-xs text-[#718397]">{item.actor_name} · {item.created_at}</p></div>) : <p className="text-sm text-[#718397]">No recent activity recorded.</p>}</div></div></section></div>;
}
