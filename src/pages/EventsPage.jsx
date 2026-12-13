import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import ShemaBrand from '../components/ShemaBrand';
import Pagination from '../components/Pagination';

const ALLOWED_ROLES = ['super_admin', 'org_admin', 'church_admin', 'branch_admin', 'event_manager'];
const TYPES = ['service', 'meeting', 'outreach', 'conference', 'other'];
const STATUSES = ['draft', 'scheduled', 'completed', 'cancelled'];
const INPUT = 'w-full bg-[#0d1b2a] border border-[#243444] rounded-lg px-3 py-2.5 text-[#f5ead6] font-sans text-sm placeholder-[#3a4a5a] focus:outline-none focus:border-[#d4af37]';
const LABEL = 'block text-[#c8b89a] font-sans text-xs mb-1';
const CARD = 'bg-[#0d1b2a] border border-[#1e3050] rounded-2xl';

function label(value) { return String(value || '').replaceAll('_', ' '); }
function toInput(value) { return value ? String(value).replace(' ', 'T').slice(0, 16) : ''; }
function toDatabase(value) { return value ? `${value.replace('T', ' ')}:00` : null; }
function displayDate(value) {
  if (!value) return 'No time set';
  const date = new Date(String(value).replace(' ', 'T'));
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}
function statusClass(status) {
  if (status === 'scheduled') return 'text-green-300 bg-green-950/50 border-green-900';
  if (status === 'draft') return 'text-amber-300 bg-amber-950/50 border-amber-900';
  if (status === 'cancelled') return 'text-red-300 bg-red-950/50 border-red-900';
  return 'text-[#9aabbc] bg-[#152333] border-[#243444]';
}

function blankForm(churchId = '') {
  return { church_id: churchId, branch_id: '', title: '', description: '', event_type: 'service', starts_at: '', ends_at: '', location: '', status: 'scheduled', registration_enabled: 0, registration_capacity: '', waitlist_enabled: 1, registration_deadline: '' };
}

function EventForm({ churches, branches, initial, defaultChurchId, onSave, onCancel }) {
  const [form, setForm] = useState(initial ? { ...blankForm(), ...initial, registration_enabled: Boolean(initial.registration_enabled), waitlist_enabled: initial.waitlist_enabled !== 0, starts_at: toInput(initial.starts_at), ends_at: toInput(initial.ends_at), registration_deadline: toInput(initial.registration_deadline) } : blankForm(defaultChurchId || churches[0]?.id || ''));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const branchOptions = branches.filter(branch => branch.church_id === form.church_id);
  function set(key, value) { setForm(current => ({ ...current, [key]: value })); }

  async function submit(event) {
    event.preventDefault(); setSaving(true); setError('');
    const payload = { ...form, registration_enabled: form.registration_enabled ? 1 : 0, registration_capacity: form.registration_capacity ? Number(form.registration_capacity) : null, waitlist_enabled: form.waitlist_enabled ? 1 : 0, registration_deadline: form.registration_deadline ? toDatabase(form.registration_deadline) : null, branch_id: form.branch_id || null, starts_at: toDatabase(form.starts_at), ends_at: toDatabase(form.ends_at), location: form.location || null, description: form.description || null };
    const result = initial?.id ? await supabase.from('church_events').update(payload).eq('id', initial.id) : await supabase.from('church_events').insert(payload).select().single();
    if (result.error) setError(result.error.message); else onSave();
    setSaving(false);
  }

  return (
    <form onSubmit={submit} className={`${CARD} p-6 space-y-5`}>
      <div><p className="text-[#d4af37] font-sans text-[10px] uppercase tracking-[0.22em]">Church calendar</p><h2 className="font-serif text-2xl mt-1">{initial?.id ? 'Edit event' : 'Create an event'}</h2></div>
      <div className="grid gap-4 md:grid-cols-3">
        <label className={LABEL}>Church *<select className={`${INPUT} mt-1`} value={form.church_id} onChange={event => setForm({ ...form, church_id: event.target.value, branch_id: '' })} required disabled={Boolean(initial?.id && churches.length === 1)}>{churches.map(church => <option key={church.id} value={church.id}>{church.name}</option>)}</select></label>
        <label className={LABEL}>Branch<select className={`${INPUT} mt-1`} value={form.branch_id || ''} onChange={event => set('branch_id', event.target.value)} disabled={!form.church_id}><option value="">Main church / no branch</option>{branchOptions.filter(branch => branch.is_active || branch.id === form.branch_id).map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label>
        <label className={LABEL}>Event type<select className={`${INPUT} mt-1`} value={form.event_type} onChange={event => set('event_type', event.target.value)}>{TYPES.map(type => <option key={type} value={type}>{label(type)}</option>)}</select></label>
      </div>
      <label className={LABEL}>Title *<input className={`${INPUT} mt-1`} value={form.title} onChange={event => set('title', event.target.value)} required placeholder="Sunday worship service" /></label>
      <div className="grid gap-4 md:grid-cols-3">
        <label className={LABEL}>Starts *<input type="datetime-local" className={`${INPUT} mt-1`} value={form.starts_at || ''} onChange={event => set('starts_at', event.target.value)} required /></label>
        <label className={LABEL}>Ends<input type="datetime-local" className={`${INPUT} mt-1`} value={form.ends_at || ''} onChange={event => set('ends_at', event.target.value)} /></label>
        <label className={LABEL}>Status<select className={`${INPUT} mt-1`} value={form.status} onChange={event => set('status', event.target.value)}>{STATUSES.map(status => <option key={status} value={status}>{label(status)}</option>)}</select></label>
      </div>
      <label className={LABEL}>Location<input className={`${INPUT} mt-1`} value={form.location || ''} onChange={event => set('location', event.target.value)} placeholder="Main auditorium" /></label>
      <section className="border border-[#243444] rounded-xl p-4 space-y-4"><div><p className="text-[#d4af37] font-sans text-xs uppercase tracking-wider">Registration</p><p className="text-[#718397] font-sans text-xs mt-1">Allow members and guests to reserve a place before the event.</p></div><div className="flex flex-wrap gap-5"><label className="inline-flex items-center gap-2 text-[#c8b89a] font-sans text-sm"><input type="checkbox" checked={Boolean(form.registration_enabled)} onChange={event => set('registration_enabled', event.target.checked)} /> Enable registration</label><label className="inline-flex items-center gap-2 text-[#c8b89a] font-sans text-sm"><input type="checkbox" checked={Boolean(form.waitlist_enabled)} onChange={event => set('waitlist_enabled', event.target.checked)} disabled={!form.registration_enabled} /> Allow waitlist</label></div>{form.registration_enabled && <div className="grid gap-4 md:grid-cols-2"><label className={LABEL}>Capacity <span className="text-[#718397]">(blank = unlimited)</span><input type="number" min="1" className={`${INPUT} mt-1`} value={form.registration_capacity || ''} onChange={event => set('registration_capacity', event.target.value)} placeholder="100" /></label><label className={LABEL}>Registration deadline<input type="datetime-local" className={`${INPUT} mt-1`} value={form.registration_deadline || ''} onChange={event => set('registration_deadline', event.target.value)} /></label></div>}</section>
      <label className={LABEL}>Description<textarea className={`${INPUT} mt-1 min-h-28`} value={form.description || ''} onChange={event => set('description', event.target.value)} placeholder="What should people know about this event?" /></label>
      {error && <p className="text-red-300 font-sans text-sm">{error}</p>}
      <div className="flex gap-3"><button type="button" onClick={onCancel} className="flex-1 border border-[#243444] text-[#6a7a8a] hover:text-[#c8b89a] font-sans py-2.5 rounded-lg text-sm">Cancel</button><button type="submit" disabled={saving} className="flex-1 bg-[#d4af37] hover:bg-[#c4a030] disabled:opacity-50 text-[#0d1b2a] font-sans font-semibold py-2.5 rounded-lg text-sm">{saving ? 'Saving…' : 'Save event'}</button></div>
    </form>
  );
}

export default function EventsPage() {
  const { profile, activeWorkspace, signOut } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [events, setEvents] = useState([]);
  const [churches, setChurches] = useState([]);
  const [branches, setBranches] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [churchFilter, setChurchFilter] = useState('all');
  const [branchFilter, setBranchFilter] = useState('all');
  const [editing, setEditing] = useState(null);
  const [notice, setNotice] = useState(null);
  const [page, setPage] = useState(1);
  const pageSize = 25;

  useEffect(() => { if (profile && !ALLOWED_ROLES.includes(profile.role) && activeWorkspace?.type !== 'organisation') navigate('/operator', { replace: true }); }, [profile, navigate, activeWorkspace?.type]);

  async function load() {
    setLoading(true);
    const [eventResult, churchResult, branchResult] = await Promise.all([
      supabase.from('church_events').select('*').order('starts_at'),
      supabase.from('churches').select('*').order('name'),
      supabase.from('church_branches').select('*').order('name'),
    ]);
    if (eventResult.error) setNotice({ type: 'error', message: eventResult.error.message });
    setEvents(eventResult.data || []); setChurches(churchResult.data || []); setBranches(branchResult.data || []); setLoading(false);
  }
  useEffect(() => { if (profile) load(); }, [profile?.id, activeWorkspace?.id]);

  const churchById = useMemo(() => new Map(churches.map(item => [item.id, item])), [churches]);
  const branchById = useMemo(() => new Map(branches.map(item => [item.id, item])), [branches]);
  const visibleEvents = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return events.filter(event => {
      const text = `${event.title} ${event.description || ''} ${event.location || ''} ${event.event_type}`.toLowerCase();
      return (!needle || text.includes(needle)) && (statusFilter === 'all' || event.status === statusFilter) && (churchFilter === 'all' || event.church_id === churchFilter) && (branchFilter === 'all' || event.branch_id === branchFilter);
    });
  }, [events, search, statusFilter, churchFilter, branchFilter]);
  const pagedEvents = visibleEvents.slice((page - 1) * pageSize, page * pageSize);
  const selectableBranches = branches.filter(branch => churchFilter === 'all' || branch.church_id === churchFilter);
  useEffect(() => { setPage(1); }, [search, statusFilter, churchFilter, branchFilter]);
  const upcoming = visibleEvents.filter(event => event.status === 'scheduled' && new Date(String(event.starts_at).replace(' ', 'T')).getTime() >= Date.now()).length;

  function showNotice(type, message) { setNotice({ type, message }); window.setTimeout(() => setNotice(null), 4500); }

  if (loading) return <div className="min-h-screen bg-[#07111b] flex flex-col items-center justify-center gap-3"><ShemaBrand size="md" /><span className="text-[#d4af37] font-serif text-xl animate-pulse">Loading events…</span></div>;

  return (
    <div className="min-h-screen bg-[#07111b] text-[#f5ead6]">
      <header className="bg-[#0b1825] border-b border-[#1e3050] px-6 py-3 flex items-center gap-4 sticky top-0 z-20"><ShemaBrand size="sm" /><span className="h-5 w-px bg-[#243444]" /><div><p className="font-serif text-[#f5ead6] text-lg">Events</p><p className="text-[#5a6a7a] font-sans text-[10px] uppercase tracking-[0.2em]">Church calendar</p></div><div className="ml-auto flex items-center gap-4"><Link to="/event-registrations" className="text-[#d4af37] hover:text-[#f5ead6] font-sans text-sm">Registrations</Link><Link to="/dashboard" className="text-[#8191a2] hover:text-[#f5ead6] font-sans text-sm">Dashboard</Link><Link to="/members" className="text-[#8191a2] hover:text-[#f5ead6] font-sans text-sm">Members</Link><Link to="/announcements" className="text-[#8191a2] hover:text-[#f5ead6] font-sans text-sm">Announcements</Link><Link to="/admin" className="text-[#8191a2] hover:text-[#f5ead6] font-sans text-sm">Admin</Link><button onClick={signOut} className="text-[#8191a2] hover:text-red-300 font-sans text-sm">Sign out</button></div></header>
      <main className="max-w-[1300px] mx-auto p-5 lg:p-8 space-y-6">
        {notice && <div className={`rounded-xl border px-4 py-3 font-sans text-sm ${notice.type === 'error' ? 'border-red-900 bg-red-950/50 text-red-200' : 'border-green-900 bg-green-950/50 text-green-200'}`}>{notice.message}</div>}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4"><div><p className="text-[#d4af37] font-sans text-[10px] uppercase tracking-[0.3em]">{activeWorkspace?.type === 'organisation' ? 'Organisation management' : 'Church management'}</p><h1 className="font-serif text-4xl mt-2">{activeWorkspace?.type === 'organisation' ? 'Events across your churches' : 'Plan what is happening'}</h1><p className="text-[#718397] font-sans text-sm mt-2">Keep services, meetings, outreach, and conferences visible to the whole church team.</p></div><button onClick={() => setEditing('new')} className="bg-[#d4af37] text-[#07111b] rounded-lg px-5 py-2.5 font-sans font-semibold text-sm self-start">+ Add event</button></div>
        <section className="grid gap-4 sm:grid-cols-3"><div className={`${CARD} p-5`}><p className="text-[#718397] font-sans text-[10px] uppercase tracking-wider">Upcoming scheduled</p><p className="text-[#d4af37] font-serif text-3xl mt-2">{upcoming}</p></div><div className={`${CARD} p-5`}><p className="text-[#718397] font-sans text-[10px] uppercase tracking-wider">Visible records</p><p className="text-[#c8b89a] font-serif text-3xl mt-2">{visibleEvents.length}</p></div><div className={`${CARD} p-5`}><p className="text-[#718397] font-sans text-[10px] uppercase tracking-wider">Branches covered</p><p className="text-[#c8b89a] font-serif text-3xl mt-2">{new Set(visibleEvents.filter(event => event.branch_id).map(event => event.branch_id)).size}</p></div></section>
        {editing && <EventForm churches={churches} branches={branches} initial={editing === 'new' ? null : editing} defaultChurchId={activeWorkspace?.church_id || profile?.church_id} onSave={() => { setEditing(null); showNotice('success', editing === 'new' ? 'Event created.' : 'Event updated.'); load(); }} onCancel={() => setEditing(null)} />}
        <section className={`${CARD} p-5`}><div className="grid gap-3 lg:grid-cols-[2fr_1fr_1fr_1fr]"><input className={INPUT} value={search} onChange={event => setSearch(event.target.value)} placeholder="Search events, locations, or descriptions" /><select className={INPUT} value={churchFilter} onChange={event => { setChurchFilter(event.target.value); setBranchFilter('all'); }}><option value="all">All churches</option>{churches.map(church => <option key={church.id} value={church.id}>{church.name}</option>)}</select><select className={INPUT} value={branchFilter} onChange={event => setBranchFilter(event.target.value)}><option value="all">All branches</option>{selectableBranches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select><select className={INPUT} value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option value="all">All statuses</option>{STATUSES.map(status => <option key={status} value={status}>{label(status)}</option>)}</select></div></section>
         <section className="space-y-3">{pagedEvents.map(event => <article key={event.id} className={`${CARD} p-5 flex flex-col lg:flex-row lg:items-center gap-5`}><div className="w-16 h-16 rounded-xl bg-[#152333] border border-[#243444] flex flex-col items-center justify-center shrink-0"><span className="text-[#d4af37] font-sans text-[10px] uppercase">{new Date(String(event.starts_at).replace(' ', 'T')).toLocaleDateString(undefined, { month: 'short' })}</span><span className="text-[#f5ead6] font-serif text-2xl">{new Date(String(event.starts_at).replace(' ', 'T')).getDate()}</span></div><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h2 className="text-[#f5ead6] font-sans font-semibold text-lg">{event.title}</h2><span className={`inline-flex rounded-full border px-2 py-1 text-[10px] uppercase tracking-wider font-sans ${statusClass(event.status)}`}>{label(event.status)}</span><span className="text-[#718397] font-sans text-[10px] uppercase tracking-wider">{label(event.event_type)}</span></div><p className="text-[#d4af37] font-sans text-sm mt-2">{displayDate(event.starts_at)}{event.ends_at ? ` – ${displayDate(event.ends_at)}` : ''}</p><p className="text-[#8191a2] font-sans text-xs mt-1">{churchById.get(event.church_id)?.name || 'Church'} · {branchById.get(event.branch_id)?.name || 'Main church'}{event.location ? ` · ${event.location}` : ''}</p>{event.description && <p className="text-[#718397] font-sans text-sm mt-3 line-clamp-2">{event.description}</p>}</div><button onClick={() => setEditing(event)} className="border border-[#243444] text-[#8191a2] hover:text-[#f5ead6] rounded-lg px-3 py-1.5 font-sans text-xs self-start">Edit</button></article>)}{!visibleEvents.length && <div className={`${CARD} px-5 py-14 text-center text-[#718397] font-sans text-sm`}>No events match these filters.</div>}{visibleEvents.length > 0 && <Pagination page={page} pageSize={pageSize} total={visibleEvents.length} onPage={setPage} label="events" />}</section>
      </main>
    </div>
  );
}
