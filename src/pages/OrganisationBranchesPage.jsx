import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';

const CARD = 'rounded-2xl border border-[#1e3050] bg-[#0d1b2a]';
const INPUT = 'w-full rounded-lg border border-[#29445A] bg-[#0a1622] px-3 py-2.5 text-sm text-[#F3F5F8] outline-none focus:border-[#13D9EA]';

function Metric({ label, value, detail }) {
  return <div className={`${CARD} p-5`}><p className="text-[10px] uppercase tracking-[0.18em] text-[#718397]">{label}</p><p className="mt-3 text-3xl font-semibold text-[#8BD6E8]">{Number(value || 0).toLocaleString()}</p><p className="mt-1 text-xs text-[#718397]">{detail}</p></div>;
}

function BranchForm({ churches, initial, onCancel, onSaved }) {
  const [form, setForm] = useState(() => ({
    church_id: initial?.church_id || churches[0]?.id || '',
    name: initial?.name || '',
    code: initial?.code || '',
    country: initial?.country || '',
    region: initial?.region || '',
    city: initial?.city || '',
    address: initial?.address || '',
    phone: initial?.phone || '',
    contact_email: initial?.contact_email || '',
    postal_code: initial?.postal_code || '',
    timezone: initial?.timezone || '',
    is_active: initial?.is_active !== 0,
    discoverable: initial?.discoverable !== 0,
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (key, value) => setForm(current => ({ ...current, [key]: value }));

  async function submit(event) {
    event.preventDefault();
    setSaving(true); setError('');
    const payload = { ...form, is_active: form.is_active ? 1 : 0, discoverable: form.discoverable ? 1 : 0 };
    const result = initial?.id
      ? await supabase.from('church_branches').update(payload).eq('id', initial.id)
      : await supabase.from('church_branches').insert(payload);
    if (result.error) setError(result.error.message);
    else onSaved();
    setSaving(false);
  }

  return <form onSubmit={submit} className={`${CARD} p-6`}>
    <div className="flex items-start gap-4"><div className="mr-auto"><p className="text-[10px] uppercase tracking-[0.2em] text-[#13D9EA]">Branch setup</p><h2 className="mt-1 text-xl font-semibold text-[#F3F5F8]">{initial?.id ? 'Edit branch' : 'Add a branch'}</h2><p className="mt-1 text-sm text-[#7F91A3]">Keep each campus, location or assembly under the correct church.</p></div><button type="button" onClick={onCancel} className="text-sm text-[#AFC2D0] hover:text-[#F3F5F8]">Close</button></div>
    <div className="mt-6 grid gap-4 md:grid-cols-2">
      <label className="text-xs text-[#AFC2D0]">Parent church *<select className={`${INPUT} mt-1`} required disabled={Boolean(initial?.id)} value={form.church_id} onChange={event => set('church_id', event.target.value)}><option value="">Select church</option>{churches.map(church => <option key={church.id} value={church.id}>{church.name}</option>)}</select></label>
      <label className="text-xs text-[#AFC2D0]">Branch name *<input className={`${INPUT} mt-1`} required value={form.name} onChange={event => set('name', event.target.value)} placeholder="Main campus" /></label>
      <label className="text-xs text-[#AFC2D0]">Branch code<input className={`${INPUT} mt-1`} value={form.code} onChange={event => set('code', event.target.value)} placeholder="Optional discovery code" /></label>
      <label className="text-xs text-[#AFC2D0]">Country<input className={`${INPUT} mt-1`} value={form.country} onChange={event => set('country', event.target.value)} /></label>
      <label className="text-xs text-[#AFC2D0]">Region / state<input className={`${INPUT} mt-1`} value={form.region} onChange={event => set('region', event.target.value)} /></label>
      <label className="text-xs text-[#AFC2D0]">City<input className={`${INPUT} mt-1`} value={form.city} onChange={event => set('city', event.target.value)} /></label>
      <label className="text-xs text-[#AFC2D0] md:col-span-2">Address<input className={`${INPUT} mt-1`} value={form.address} onChange={event => set('address', event.target.value)} placeholder="Optional branch address" /></label>
      <label className="text-xs text-[#AFC2D0]">Contact phone<input className={`${INPUT} mt-1`} value={form.phone} onChange={event => set('phone', event.target.value)} /></label>
      <label className="text-xs text-[#AFC2D0]">Contact email<input className={`${INPUT} mt-1`} type="email" value={form.contact_email} onChange={event => set('contact_email', event.target.value)} /></label>
    </div>
    <div className="mt-5 flex flex-wrap gap-5 text-sm text-[#AFC2D0]"><label className="flex items-center gap-2"><input type="checkbox" checked={form.is_active} onChange={event => set('is_active', event.target.checked)} className="accent-[#13D9EA]" /> Active branch</label><label className="flex items-center gap-2"><input type="checkbox" checked={form.discoverable} onChange={event => set('discoverable', event.target.checked)} className="accent-[#13D9EA]" /> Show in discovery</label></div>
    {error && <div className="mt-4 rounded-lg border border-red-900 bg-red-950/50 px-3 py-2 text-sm text-red-100">{error}</div>}
    <div className="mt-6 flex justify-end gap-3"><button type="button" onClick={onCancel} className="rounded-lg border border-[#29445A] px-4 py-2.5 text-sm text-[#AFC2D0]">Cancel</button><button disabled={saving} className="rounded-lg bg-[#13D9EA] px-5 py-2.5 text-sm font-semibold text-[#06202A] disabled:opacity-50">{saving ? 'Saving…' : initial?.id ? 'Save changes' : 'Create branch'}</button></div>
  </form>;
}

export default function OrganisationBranchesPage() {
  const { activeWorkspace } = useAuth();
  const [churches, setChurches] = useState([]);
  const [branches, setBranches] = useState([]);
  const [editing, setEditing] = useState(null);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const pageSize = 12;

  async function load() {
    if (activeWorkspace?.type !== 'organisation') return;
    setLoading(true); setError('');
    const [churchResult, branchResult] = await Promise.all([
      supabase.from('churches').select('id,name').eq('org_id', activeWorkspace.organisation_id).order('name'),
      supabase.from('church_branches').select('*').order('name'),
    ]);
    const failed = [churchResult, branchResult].find(result => result.error);
    if (failed) setError(failed.error.message);
    setChurches(churchResult.data || []); setBranches(branchResult.data || []); setLoading(false);
  }
  useEffect(() => { load(); }, [activeWorkspace?.id]);

  const churchById = useMemo(() => new Map(churches.map(church => [church.id, church])), [churches]);
  const rows = useMemo(() => branches.filter(branch => {
    const church = churchById.get(branch.church_id);
    const haystack = [branch.name, branch.code, branch.country, branch.region, branch.city, church?.name].filter(Boolean).join(' ').toLowerCase();
    return (!query || haystack.includes(query.toLowerCase())) && (!status || (status === 'active' ? branch.is_active : !branch.is_active));
  }), [branches, churchById, query, status]);
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const paged = rows.slice((page - 1) * pageSize, page * pageSize);
  useEffect(() => setPage(1), [query, status]);

  async function toggle(branch) {
    const result = await supabase.from('church_branches').update({ is_active: branch.is_active ? 0 : 1 }).eq('id', branch.id);
    if (result.error) setError(result.error.message); else load();
  }

  if (loading) return <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center text-[#8BD6E8]">Loading branches…</div>;
  return <div className="mx-auto max-w-[1700px] space-y-7 p-6 lg:p-8">
    <div className="flex flex-wrap items-end gap-4"><div className="mr-auto"><p className="text-[10px] uppercase tracking-[0.24em] text-[#13D9EA]">Organisation management</p><h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#F3F5F8]">Branches</h1><p className="mt-1 text-sm text-[#7F91A3]">Manage campuses and locations across every church in this organisation.</p></div><button onClick={() => setEditing('new')} className="rounded-lg bg-[#13D9EA] px-4 py-2.5 text-sm font-semibold text-[#06202A]">+ Add Branch</button></div>
    <section className="grid gap-4 sm:grid-cols-3"><Metric label="Total branches" value={branches.length} detail="Across this organisation" /><Metric label="Active branches" value={branches.filter(branch => branch.is_active).length} detail="Currently operational" /><Metric label="Churches with branches" value={new Set(branches.map(branch => branch.church_id)).size} detail={`Of ${churches.length} churches`} /></section>
    {editing && <BranchForm churches={churches} initial={editing === 'new' ? null : editing} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    {error && <div className="rounded-xl border border-red-900 bg-red-950/50 px-4 py-3 text-sm text-red-100">{error}</div>}
    <section className={`${CARD} p-4`}><div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_180px_auto]"><input className={INPUT} placeholder="Search branch, church, city or code…" value={query} onChange={event => setQuery(event.target.value)} /><select className={INPUT} value={status} onChange={event => setStatus(event.target.value)}><option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select><button type="button" onClick={() => { setQuery(''); setStatus(''); }} className="rounded-lg border border-[#29445A] px-4 py-2 text-sm text-[#AFC2D0]">Clear</button></div></section>
    <section className={`${CARD} overflow-hidden`}><div className="flex items-center gap-3 border-b border-[#1e3050] px-5 py-4"><h2 className="mr-auto font-semibold text-[#F3F5F8]">{rows.length} branch{rows.length === 1 ? '' : 'es'} found</h2><span className="text-xs text-[#718397]">Page {page} of {pageCount}</span></div><div className="hidden grid-cols-5 gap-3 border-b border-[#1e3050] px-5 py-3 text-[10px] uppercase tracking-[0.16em] text-[#718397] md:grid"><span>Branch</span><span>Church</span><span>Location</span><span>Status</span><span>Actions</span></div>{paged.map(branch => <div key={branch.id} className="grid gap-3 border-b border-[#16283B] px-5 py-4 last:border-0 md:grid-cols-5 md:items-center"><div className="min-w-0"><p className="truncate font-semibold text-[#F3F5F8]">{branch.name}</p><p className="mt-1 truncate text-xs text-[#718397]">{branch.code || 'No branch code'}</p></div><p className="min-w-0 truncate text-sm text-[#AFC2D0]">{churchById.get(branch.church_id)?.name || 'Unknown church'}</p><p className="min-w-0 truncate text-sm text-[#AFC2D0]">{[branch.city, branch.region, branch.country].filter(Boolean).join(', ') || 'Location not configured'}</p><span className={`w-fit rounded-full border px-2 py-1 text-[10px] ${branch.is_active ? 'border-green-900 text-green-300' : 'border-amber-900 text-amber-300'}`}>{branch.is_active ? 'Active' : 'Inactive'}</span><div className="flex min-w-0 flex-wrap gap-2"><button onClick={() => setEditing(branch)} className="rounded-lg border border-[#29445A] px-3 py-1.5 text-xs text-[#AFC2D0] hover:text-[#F3F5F8]">Edit</button><button onClick={() => toggle(branch)} className="rounded-lg border border-[#29445A] px-3 py-1.5 text-xs text-[#AFC2D0] hover:text-[#13D9EA]">{branch.is_active ? 'Deactivate' : 'Activate'}</button></div></div>)}{!paged.length && <div className="px-5 py-14 text-center text-sm text-[#718397]">{branches.length ? 'No branches match these filters.' : 'No branches have been created yet.'}</div>}<div className="flex items-center justify-between border-t border-[#1e3050] px-5 py-4"><p className="text-xs text-[#718397]">Showing {paged.length} of {rows.length}</p><div className="flex gap-2"><button disabled={page === 1} onClick={() => setPage(current => current - 1)} className="rounded-lg border border-[#29445A] px-3 py-2 text-xs text-[#AFC2D0] disabled:opacity-40">Previous</button><button disabled={page >= pageCount} onClick={() => setPage(current => current + 1)} className="rounded-lg border border-[#29445A] px-3 py-2 text-xs text-[#AFC2D0] disabled:opacity-40">Next</button></div></div></section>
  </div>;
}
