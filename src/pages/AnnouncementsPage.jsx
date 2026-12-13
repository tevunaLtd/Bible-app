import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import ShemaBrand from '../components/ShemaBrand';
import Pagination from '../components/Pagination';

const ALLOWED_ROLES = ['super_admin', 'org_admin', 'church_admin', 'branch_admin'];
const STATUSES = ['draft', 'published', 'archived'];
const INPUT = 'w-full bg-[#0d1b2a] border border-[#243444] rounded-lg px-3 py-2.5 text-[#f5ead6] font-sans text-sm placeholder-[#3a4a5a] focus:outline-none focus:border-[#d4af37]';
const LABEL = 'block text-[#c8b89a] font-sans text-xs mb-1';
const CARD = 'bg-[#0d1b2a] border border-[#1e3050] rounded-2xl';

function label(value) { return String(value || '').replaceAll('_', ' '); }
function toInput(value) { return value ? String(value).replace(' ', 'T').slice(0, 16) : ''; }
function toDatabase(value) { return value ? `${value.replace('T', ' ')}:00` : null; }
function displayDate(value) {
  if (!value) return 'No publication date';
  const date = new Date(String(value).replace(' ', 'T'));
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}
function statusClass(status) {
  if (status === 'published') return 'text-green-300 bg-green-950/50 border-green-900';
  if (status === 'draft') return 'text-amber-300 bg-amber-950/50 border-amber-900';
  return 'text-[#9aabbc] bg-[#152333] border-[#243444]';
}

function blankForm(churchId = '') { return { church_id: churchId, branch_id: '', title: '', body: '', status: 'draft', publish_at: '', expires_at: '' }; }

function AnnouncementForm({ churches, branches, initial, defaultChurchId, onSave, onCancel }) {
  const [form, setForm] = useState(initial ? { ...blankForm(), ...initial, publish_at: toInput(initial.publish_at), expires_at: toInput(initial.expires_at) } : blankForm(defaultChurchId || churches[0]?.id || ''));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const branchOptions = branches.filter(branch => branch.church_id === form.church_id);
  function set(key, value) { setForm(current => ({ ...current, [key]: value })); }

  async function submit(event) {
    event.preventDefault(); setSaving(true); setError('');
    const payload = { ...form, branch_id: form.branch_id || null, publish_at: toDatabase(form.publish_at), expires_at: toDatabase(form.expires_at) };
    const result = initial?.id ? await supabase.from('church_announcements').update(payload).eq('id', initial.id) : await supabase.from('church_announcements').insert(payload).select().single();
    if (result.error) setError(result.error.message); else onSave();
    setSaving(false);
  }

  return (
    <form onSubmit={submit} className={`${CARD} p-6 space-y-5`}>
      <div><p className="text-[#d4af37] font-sans text-[10px] uppercase tracking-[0.22em]">Church communication</p><h2 className="font-serif text-2xl mt-1">{initial?.id ? 'Edit announcement' : 'Create an announcement'}</h2></div>
      <div className="grid gap-4 md:grid-cols-3"><label className={LABEL}>Church *<select className={`${INPUT} mt-1`} value={form.church_id} onChange={event => setForm({ ...form, church_id: event.target.value, branch_id: '' })} required disabled={Boolean(initial?.id && churches.length === 1)}>{churches.map(church => <option key={church.id} value={church.id}>{church.name}</option>)}</select></label><label className={LABEL}>Branch<select className={`${INPUT} mt-1`} value={form.branch_id || ''} onChange={event => set('branch_id', event.target.value)} disabled={!form.church_id}><option value="">Whole church / no branch</option>{branchOptions.filter(branch => branch.is_active || branch.id === form.branch_id).map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label><label className={LABEL}>Status<select className={`${INPUT} mt-1`} value={form.status} onChange={event => set('status', event.target.value)}>{STATUSES.map(status => <option key={status} value={status}>{label(status)}</option>)}</select></label></div>
      <label className={LABEL}>Title *<input className={`${INPUT} mt-1`} value={form.title} onChange={event => set('title', event.target.value)} required placeholder="Choir rehearsal moved to Saturday" /></label>
      <div className="grid gap-4 md:grid-cols-2"><label className={LABEL}>Publish at<input type="datetime-local" className={`${INPUT} mt-1`} value={form.publish_at || ''} onChange={event => set('publish_at', event.target.value)} /></label><label className={LABEL}>Expires at<input type="datetime-local" className={`${INPUT} mt-1`} value={form.expires_at || ''} onChange={event => set('expires_at', event.target.value)} /></label></div>
      <label className={LABEL}>Announcement content *<textarea className={`${INPUT} mt-1 min-h-40`} value={form.body} onChange={event => set('body', event.target.value)} required placeholder="Write the full notice here…" /></label>
      {error && <p className="text-red-300 font-sans text-sm">{error}</p>}
      <div className="flex gap-3"><button type="button" onClick={onCancel} className="flex-1 border border-[#243444] text-[#6a7a8a] hover:text-[#c8b89a] font-sans py-2.5 rounded-lg text-sm">Cancel</button><button type="submit" disabled={saving} className="flex-1 bg-[#d4af37] hover:bg-[#c4a030] disabled:opacity-50 text-[#0d1b2a] font-sans font-semibold py-2.5 rounded-lg text-sm">{saving ? 'Saving…' : 'Save announcement'}</button></div>
    </form>
  );
}

export default function AnnouncementsPage() {
  const { profile, activeWorkspace, signOut } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [announcements, setAnnouncements] = useState([]);
  const [churches, setChurches] = useState([]);
  const [branches, setBranches] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [editing, setEditing] = useState(null);
  const [notice, setNotice] = useState(null);
  const [page, setPage] = useState(1);
  const pageSize = 25;

  useEffect(() => { if (profile && !ALLOWED_ROLES.includes(profile.role) && activeWorkspace?.type !== 'organisation') navigate('/operator', { replace: true }); }, [profile, navigate, activeWorkspace?.type]);
  async function load() {
    setLoading(true);
    const [announcementResult, churchResult, branchResult] = await Promise.all([
      supabase.from('church_announcements').select('*').order('created_at', { ascending: false }),
      supabase.from('churches').select('*').order('name'),
      supabase.from('church_branches').select('*').order('name'),
    ]);
    if (announcementResult.error) setNotice({ type: 'error', message: announcementResult.error.message });
    setAnnouncements(announcementResult.data || []); setChurches(churchResult.data || []); setBranches(branchResult.data || []); setLoading(false);
  }
  useEffect(() => { if (profile) load(); }, [profile?.id]);
  const churchById = useMemo(() => new Map(churches.map(item => [item.id, item])), [churches]);
  const branchById = useMemo(() => new Map(branches.map(item => [item.id, item])), [branches]);
  const visibleAnnouncements = useMemo(() => { const needle = search.trim().toLowerCase(); return announcements.filter(item => { const text = `${item.title} ${item.body}`.toLowerCase(); return (!needle || text.includes(needle)) && (statusFilter === 'all' || item.status === statusFilter); }); }, [announcements, search, statusFilter]);
  const pagedAnnouncements = visibleAnnouncements.slice((page - 1) * pageSize, page * pageSize);
  useEffect(() => { setPage(1); }, [search, statusFilter]);
  const published = announcements.filter(item => item.status === 'published').length;
  function showNotice(type, message) { setNotice({ type, message }); window.setTimeout(() => setNotice(null), 4500); }
  if (loading) return <div className="min-h-screen bg-[#07111b] flex flex-col items-center justify-center gap-3"><ShemaBrand size="md" /><span className="text-[#d4af37] font-serif text-xl animate-pulse">Loading announcements…</span></div>;

  return (
     <div className="min-h-screen bg-[#07111b] text-[#f5ead6]"><header className="bg-[#0b1825] border-b border-[#1e3050] px-6 py-3 flex items-center gap-4 sticky top-0 z-20"><ShemaBrand size="sm" /><span className="h-5 w-px bg-[#243444]" /><div><p className="font-serif text-[#f5ead6] text-lg">Announcements</p><p className="text-[#5a6a7a] font-sans text-[10px] uppercase tracking-[0.2em]">Church communication</p></div><div className="ml-auto flex items-center gap-4"><Link to="/dashboard" className="text-[#8191a2] hover:text-[#f5ead6] font-sans text-sm">Dashboard</Link><Link to="/members" className="text-[#8191a2] hover:text-[#f5ead6] font-sans text-sm">Members</Link><Link to="/events" className="text-[#8191a2] hover:text-[#f5ead6] font-sans text-sm">Events</Link><Link to="/admin" className="text-[#8191a2] hover:text-[#f5ead6] font-sans text-sm">Admin</Link><button onClick={signOut} className="text-[#8191a2] hover:text-red-300 font-sans text-sm">Sign out</button></div></header><main className="max-w-[1300px] mx-auto p-5 lg:p-8 space-y-6">{notice && <div className={`rounded-xl border px-4 py-3 font-sans text-sm ${notice.type === 'error' ? 'border-red-900 bg-red-950/50 text-red-200' : 'border-green-900 bg-green-950/50 text-green-200'}`}>{notice.message}</div>}<div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4"><div><p className="text-[#d4af37] font-sans text-[10px] uppercase tracking-[0.3em]">Church management</p><h1 className="font-serif text-4xl mt-2">Keep everyone informed</h1><p className="text-[#718397] font-sans text-sm mt-2">Prepare church-wide or branch-specific notices with clear publication windows.</p></div><button onClick={() => setEditing('new')} className="bg-[#d4af37] text-[#07111b] rounded-lg px-5 py-2.5 font-sans font-semibold text-sm self-start">+ Add announcement</button></div><section className="grid gap-4 sm:grid-cols-3"><div className={`${CARD} p-5`}><p className="text-[#718397] font-sans text-[10px] uppercase tracking-wider">Published</p><p className="text-green-300 font-serif text-3xl mt-2">{published}</p></div><div className={`${CARD} p-5`}><p className="text-[#718397] font-sans text-[10px] uppercase tracking-wider">Drafts</p><p className="text-amber-300 font-serif text-3xl mt-2">{announcements.filter(item => item.status === 'draft').length}</p></div><div className={`${CARD} p-5`}><p className="text-[#718397] font-sans text-[10px] uppercase tracking-wider">Total records</p><p className="text-[#c8b89a] font-serif text-3xl mt-2">{announcements.length}</p></div></section>{editing && <AnnouncementForm churches={churches} branches={branches} initial={editing === 'new' ? null : editing} defaultChurchId={profile?.church_id} onSave={() => { setEditing(null); showNotice('success', editing === 'new' ? 'Announcement created.' : 'Announcement updated.'); load(); }} onCancel={() => setEditing(null)} />}<section className={`${CARD} p-5`}><div className="grid gap-3 lg:grid-cols-[2fr_1fr]"><input className={INPUT} value={search} onChange={event => setSearch(event.target.value)} placeholder="Search announcements" /><select className={INPUT} value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option value="all">All statuses</option>{STATUSES.map(status => <option key={status} value={status}>{label(status)}</option>)}</select></div></section><section className="space-y-3">{pagedAnnouncements.map(item => <article key={item.id} className={`${CARD} p-5`}><div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h2 className="text-[#f5ead6] font-sans font-semibold text-lg">{item.title}</h2><span className={`inline-flex rounded-full border px-2 py-1 text-[10px] uppercase tracking-wider font-sans ${statusClass(item.status)}`}>{label(item.status)}</span></div><p className="text-[#d4af37] font-sans text-xs mt-2">{churchById.get(item.church_id)?.name || 'Church'} · {branchById.get(item.branch_id)?.name || 'Whole church'} · Publish: {displayDate(item.publish_at)}</p><p className="text-[#718397] font-sans text-sm mt-4 whitespace-pre-wrap line-clamp-4">{item.body}</p>{item.expires_at && <p className="text-[#5a6a7a] font-sans text-xs mt-3">Expires: {displayDate(item.expires_at)}</p>}</div><button onClick={() => setEditing(item)} className="border border-[#243444] text-[#8191a2] hover:text-[#f5ead6] rounded-lg px-3 py-1.5 font-sans text-xs self-start">Edit</button></div></article>)}{!visibleAnnouncements.length && <div className={`${CARD} px-5 py-14 text-center text-[#718397] font-sans text-sm`}>No announcements match these filters.</div>}{visibleAnnouncements.length > 0 && <Pagination page={page} pageSize={pageSize} total={visibleAnnouncements.length} onPage={setPage} label="announcements" />}</section></main></div>
  );
}
