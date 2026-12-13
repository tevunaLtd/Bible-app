import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import ShemaBrand from '../components/ShemaBrand';
import Pagination from '../components/Pagination';

const ALLOWED_ROLES = ['super_admin', 'org_admin', 'church_admin', 'branch_admin'];
const STATUSES = ['active', 'visitor', 'inactive'];
const INPUT = 'w-full bg-[#0d1b2a] border border-[#243444] rounded-lg px-3 py-2.5 text-[#f5ead6] font-sans text-sm placeholder-[#3a4a5a] focus:outline-none focus:border-[#d4af37]';
const LABEL = 'block text-[#c8b89a] font-sans text-xs mb-1';
const CARD = 'bg-[#0d1b2a] border border-[#1e3050] rounded-2xl';

function label(value) { return String(value || '').replaceAll('_', ' '); }

function dateLabel(value) {
  if (!value) return '—';
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function statusClass(status) {
  if (status === 'active') return 'text-green-300 bg-green-950/50 border-green-900';
  if (status === 'visitor') return 'text-amber-300 bg-amber-950/50 border-amber-900';
  return 'text-[#9aabbc] bg-[#152333] border-[#243444]';
}

function blankForm(churchId = '', branchId = '') {
  return {
    church_id: churchId,
    branch_id: branchId,
    membership_number: '',
    first_name: '',
    last_name: '',
    other_names: '',
    gender: '',
    date_of_birth: '',
    phone: '',
    email: '',
    address: '',
    household_name: '',
    emergency_contact_name: '',
    emergency_contact_phone: '',
    status: 'active',
    join_date: '',
    notes: '',
  };
}

function MemberForm({ churches, branches, initial, defaultChurchId, onSave, onCancel }) {
  const [form, setForm] = useState(initial ? { ...blankForm(), ...initial } : blankForm(defaultChurchId || churches[0]?.id || ''));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const branchOptions = branches.filter(branch => branch.church_id === form.church_id);

  function set(key, value) { setForm(current => ({ ...current, [key]: value })); }

  async function submit(event) {
    event.preventDefault();
    setSaving(true); setError('');
    const payload = {
      ...form,
      branch_id: form.branch_id || null,
      membership_number: form.membership_number || null,
      other_names: form.other_names || null,
      gender: form.gender || null,
      date_of_birth: form.date_of_birth || null,
      phone: form.phone || null,
      email: form.email || null,
      address: form.address || null,
      household_name: form.household_name || null,
      emergency_contact_name: form.emergency_contact_name || null,
      emergency_contact_phone: form.emergency_contact_phone || null,
      join_date: form.join_date || null,
      notes: form.notes || null,
    };
    const result = initial?.id
      ? await supabase.from('church_members').update(payload).eq('id', initial.id)
      : await supabase.from('church_members').insert(payload).select().single();
    if (result.error) setError(result.error.message);
    else onSave();
    setSaving(false);
  }

  return (
    <form onSubmit={submit} className={`${CARD} p-6 space-y-5`}>
      <div className="flex items-start justify-between gap-4">
        <div><p className="text-[#d4af37] font-sans text-[10px] uppercase tracking-[0.22em]">Member record</p><h2 className="font-serif text-2xl mt-1">{initial?.id ? 'Edit member' : 'Add a member'}</h2></div>
        <span className="text-[#5a6a7a] font-sans text-xs">All changes are saved to MySQL</span>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <label className={LABEL}>Church *<select className={`${INPUT} mt-1`} value={form.church_id} onChange={event => setForm({ ...form, church_id: event.target.value, branch_id: '' })} required disabled={Boolean(initial?.id && churches.length === 1)}>{churches.map(church => <option key={church.id} value={church.id}>{church.name}</option>)}</select></label>
        <label className={LABEL}>Branch<select className={`${INPUT} mt-1`} value={form.branch_id || ''} onChange={event => set('branch_id', event.target.value)} disabled={!form.church_id}><option value="">Main church / no branch</option>{branchOptions.filter(branch => branch.is_active || branch.id === form.branch_id).map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label>
        <label className={LABEL}>Membership number<input className={`${INPUT} mt-1`} value={form.membership_number || ''} onChange={event => set('membership_number', event.target.value)} placeholder="Optional ID" /></label>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <label className={LABEL}>First name *<input className={`${INPUT} mt-1`} value={form.first_name} onChange={event => set('first_name', event.target.value)} required /></label>
        <label className={LABEL}>Last name *<input className={`${INPUT} mt-1`} value={form.last_name} onChange={event => set('last_name', event.target.value)} required /></label>
        <label className={LABEL}>Other names<input className={`${INPUT} mt-1`} value={form.other_names || ''} onChange={event => set('other_names', event.target.value)} /></label>
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        <label className={LABEL}>Status<select className={`${INPUT} mt-1`} value={form.status} onChange={event => set('status', event.target.value)}>{STATUSES.map(status => <option key={status} value={status}>{label(status)}</option>)}</select></label>
        <label className={LABEL}>Gender<select className={`${INPUT} mt-1`} value={form.gender || ''} onChange={event => set('gender', event.target.value)}><option value="">Not specified</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option></select></label>
        <label className={LABEL}>Date of birth<input type="date" className={`${INPUT} mt-1`} value={form.date_of_birth || ''} onChange={event => set('date_of_birth', event.target.value)} /></label>
        <label className={LABEL}>Join date<input type="date" className={`${INPUT} mt-1`} value={form.join_date || ''} onChange={event => set('join_date', event.target.value)} /></label>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <label className={LABEL}>Phone<input className={`${INPUT} mt-1`} value={form.phone || ''} onChange={event => set('phone', event.target.value)} /></label>
        <label className={LABEL}>Email<input type="email" className={`${INPUT} mt-1`} value={form.email || ''} onChange={event => set('email', event.target.value)} /></label>
        <label className={LABEL}>Address<textarea className={`${INPUT} mt-1 min-h-20`} value={form.address || ''} onChange={event => set('address', event.target.value)} /></label>
        <label className={LABEL}>Household name<input className={`${INPUT} mt-1`} value={form.household_name || ''} onChange={event => set('household_name', event.target.value)} placeholder="e.g. Adeyemi family" /></label>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <label className={LABEL}>Emergency contact<input className={`${INPUT} mt-1`} value={form.emergency_contact_name || ''} onChange={event => set('emergency_contact_name', event.target.value)} /></label>
        <label className={LABEL}>Emergency phone<input className={`${INPUT} mt-1`} value={form.emergency_contact_phone || ''} onChange={event => set('emergency_contact_phone', event.target.value)} /></label>
      </div>

      <label className={LABEL}>Notes<textarea className={`${INPUT} mt-1 min-h-24`} value={form.notes || ''} onChange={event => set('notes', event.target.value)} placeholder="Pastoral or administrative notes" /></label>
      {error && <p className="text-red-300 font-sans text-sm">{error}</p>}
      <div className="flex gap-3 pt-1"><button type="button" onClick={onCancel} className="flex-1 border border-[#243444] text-[#6a7a8a] hover:text-[#c8b89a] font-sans py-2.5 rounded-lg text-sm">Cancel</button><button type="submit" disabled={saving} className="flex-1 bg-[#d4af37] hover:bg-[#c4a030] disabled:opacity-50 text-[#0d1b2a] font-sans font-semibold py-2.5 rounded-lg text-sm">{saving ? 'Saving…' : 'Save member'}</button></div>
    </form>
  );
}

function exportCsv(rows, churchesById, branchesById) {
  const headers = ['Member number', 'First name', 'Last name', 'Other names', 'Status', 'Church', 'Branch', 'Phone', 'Email', 'Join date'];
  const values = rows.map(member => [
    member.membership_number || '', member.first_name, member.last_name, member.other_names || '', member.status,
    churchesById.get(member.church_id)?.name || '', branchesById.get(member.branch_id)?.name || '', member.phone || '', member.email || '', member.join_date || '',
  ]);
  const csv = [headers, ...values].map(row => row.map(value => `"${String(value).replaceAll('"', '""')}"`).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a'); link.href = url; link.download = 'shema-members.csv'; link.click(); URL.revokeObjectURL(url);
}

export default function MembersPage() {
  const { profile, activeWorkspace, signOut } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [members, setMembers] = useState([]);
  const [churches, setChurches] = useState([]);
  const [branches, setBranches] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [branchFilter, setBranchFilter] = useState('all');
  const [churchFilter, setChurchFilter] = useState('all');
  const [page, setPage] = useState(1);
  const pageSize = 25;
  const [editing, setEditing] = useState(null);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    if (profile && !ALLOWED_ROLES.includes(profile.role) && activeWorkspace?.type !== 'organisation') navigate('/operator', { replace: true });
  }, [profile, navigate, activeWorkspace?.type]);

  async function load() {
    setLoading(true);
    const [memberResult, churchResult, branchResult] = await Promise.all([
      supabase.from('church_members').select('*').order('created_at', { ascending: false }),
      supabase.from('churches').select('*').order('name'),
      supabase.from('church_branches').select('*').order('name'),
    ]);
    if (memberResult.error) setNotice({ type: 'error', message: memberResult.error.message });
    setMembers(memberResult.data || []); setChurches(churchResult.data || []); setBranches(branchResult.data || []); setLoading(false);
  }

  useEffect(() => { if (profile) load(); }, [profile?.id, activeWorkspace?.id]);

  const churchesById = useMemo(() => new Map(churches.map(item => [item.id, item])), [churches]);
  const branchesById = useMemo(() => new Map(branches.map(item => [item.id, item])), [branches]);
  const visibleMembers = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return members.filter(member => {
      const text = `${member.first_name} ${member.last_name} ${member.other_names || ''} ${member.phone || ''} ${member.email || ''} ${member.membership_number || ''}`.toLowerCase();
      return (!needle || text.includes(needle)) && (statusFilter === 'all' || member.status === statusFilter) && (branchFilter === 'all' || member.branch_id === branchFilter) && (churchFilter === 'all' || member.church_id === churchFilter);
    });
  }, [members, search, statusFilter, branchFilter, churchFilter]);
  const pagedMembers = useMemo(() => visibleMembers.slice((page - 1) * pageSize, page * pageSize), [visibleMembers, page]);
  const counts = useMemo(() => STATUSES.reduce((result, status) => ({ ...result, [status]: members.filter(member => member.status === status).length }), { active: 0, visitor: 0, inactive: 0 }), [members]);
  const selectableBranches = branches.filter(branch => churchFilter === 'all' || branch.church_id === churchFilter);

  useEffect(() => { setPage(1); }, [search, statusFilter, branchFilter, churchFilter]);

  function showNotice(type, message) {
    setNotice({ type, message });
    window.setTimeout(() => setNotice(null), 4500);
  }

  if (loading) return <div className="min-h-screen bg-[#07111b] flex flex-col items-center justify-center gap-3"><ShemaBrand size="md" /><span className="text-[#d4af37] font-serif text-xl animate-pulse">Loading members…</span></div>;

  return (
    <div className="min-h-screen bg-[#07111b] text-[#f5ead6]">
      {activeWorkspace?.type !== 'organisation' && <header className="bg-[#0b1825] border-b border-[#1e3050] px-6 py-3 flex items-center gap-4 sticky top-0 z-20"><ShemaBrand size="sm" /><span className="h-5 w-px bg-[#243444]" /><div><p className="font-serif text-[#f5ead6] text-lg">Members</p><p className="text-[#5a6a7a] font-sans text-[10px] uppercase tracking-[0.2em]">Church directory</p></div><div className="ml-auto flex items-center gap-4"><Link to="/dashboard" className="text-[#8191a2] hover:text-[#f5ead6] font-sans text-sm">Dashboard</Link><Link to="/community" className="text-[#8191a2] hover:text-[#f5ead6] font-sans text-sm">Community</Link><Link to="/events" className="text-[#8191a2] hover:text-[#f5ead6] font-sans text-sm">Events</Link><Link to="/admin" className="text-[#8191a2] hover:text-[#f5ead6] font-sans text-sm">Admin</Link><Link to="/operator" className="text-[#8191a2] hover:text-[#f5ead6] font-sans text-sm">Operator</Link><button onClick={signOut} className="text-[#8191a2] hover:text-red-300 font-sans text-sm">Sign out</button></div></header>}
      <main className="max-w-[1500px] mx-auto p-5 lg:p-8 space-y-6">
        {notice && <div className={`rounded-xl border px-4 py-3 font-sans text-sm ${notice.type === 'error' ? 'border-red-900 bg-red-950/50 text-red-200' : 'border-green-900 bg-green-950/50 text-green-200'}`}>{notice.message}</div>}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4"><div><p className="text-[#d4af37] font-sans text-[10px] uppercase tracking-[0.3em]">{activeWorkspace?.type === 'organisation' ? 'Organisation management' : 'Church management'}</p><h1 className="font-serif text-4xl mt-2">{activeWorkspace?.type === 'organisation' ? 'Members across your churches' : 'People in your church'}</h1><p className="text-[#718397] font-sans text-sm mt-2">Keep member records, branch assignments, and pastoral contact details in one place.</p></div><div className="flex gap-3"><button onClick={() => setEditing('new')} className="bg-[#d4af37] text-[#07111b] rounded-lg px-5 py-2.5 font-sans font-semibold text-sm">+ Add member</button><button onClick={() => exportCsv(visibleMembers, churchesById, branchesById)} disabled={!visibleMembers.length} className="border border-[#243444] text-[#c8b89a] disabled:opacity-40 rounded-lg px-5 py-2.5 font-sans text-sm">Export CSV</button></div></div>

        <section className="grid gap-4 sm:grid-cols-3"><div className={`${CARD} p-5`}><p className="text-[#718397] font-sans text-[10px] uppercase tracking-wider">Active members</p><p className="text-[#d4af37] font-serif text-3xl mt-2">{counts.active}</p></div><div className={`${CARD} p-5`}><p className="text-[#718397] font-sans text-[10px] uppercase tracking-wider">Visitors</p><p className="text-amber-300 font-serif text-3xl mt-2">{counts.visitor}</p></div><div className={`${CARD} p-5`}><p className="text-[#718397] font-sans text-[10px] uppercase tracking-wider">Inactive records</p><p className="text-[#9aabbc] font-serif text-3xl mt-2">{counts.inactive}</p></div></section>

        {editing && <MemberForm churches={churches} branches={branches} initial={editing === 'new' ? null : editing} defaultChurchId={activeWorkspace?.church_id || profile?.church_id} onSave={() => { setEditing(null); showNotice('success', editing === 'new' ? 'Member added.' : 'Member updated.'); load(); }} onCancel={() => setEditing(null)} />}

        <section className={`${CARD} p-5`}><div className="grid gap-3 lg:grid-cols-[2fr_1fr_1fr_1fr]"><input className={INPUT} value={search} onChange={event => setSearch(event.target.value)} placeholder="Search name, phone, email, or member number" /><select className={INPUT} value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option value="all">All statuses</option>{STATUSES.map(status => <option key={status} value={status}>{label(status)}</option>)}</select><select className={INPUT} value={churchFilter} onChange={event => { setChurchFilter(event.target.value); setBranchFilter('all'); }}><option value="all">All churches</option>{churches.map(church => <option key={church.id} value={church.id}>{church.name}</option>)}</select><select className={INPUT} value={branchFilter} onChange={event => setBranchFilter(event.target.value)}><option value="all">All branches</option>{selectableBranches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></div></section>

        <section className={`${CARD} overflow-hidden`}><div className="px-5 py-4 border-b border-[#1e3050] flex items-center justify-between"><div><h2 className="font-serif text-2xl">Member directory</h2><p className="text-[#5a6a7a] font-sans text-xs mt-1">Showing {visibleMembers.length} of {members.length} records</p></div><span className="text-[#8191a2] font-sans text-xs">{branches.length} branch{branches.length === 1 ? '' : 'es'}</span></div><div className="overflow-x-auto"><table className="w-full text-left"><thead className="bg-[#0b1825] text-[#718397] font-sans text-[10px] uppercase tracking-wider"><tr><th className="px-5 py-3">Member</th><th className="px-5 py-3">Contact</th><th className="px-5 py-3">Church / branch</th><th className="px-5 py-3">Status</th><th className="px-5 py-3">Joined</th><th className="px-5 py-3"></th></tr></thead><tbody>{pagedMembers.map(member => <tr key={member.id} className="border-t border-[#15283a] hover:bg-[#102133]"><td className="px-5 py-4"><p className="text-[#f5ead6] font-sans text-sm font-medium">{member.first_name} {member.last_name}</p><p className="text-[#8191a2] font-sans text-xs">{member.other_names || member.membership_number || 'No additional details'}</p></td><td className="px-5 py-4"><p className="text-[#c8b89a] font-sans text-xs">{member.phone || '—'}</p><p className="text-[#718397] font-sans text-xs mt-1">{member.email || '—'}</p></td><td className="px-5 py-4"><p className="text-[#c8b89a] font-sans text-xs">{churchesById.get(member.church_id)?.name || '—'}</p><p className="text-[#718397] font-sans text-xs mt-1">{branchesById.get(member.branch_id)?.name || 'Main church'}</p></td><td className="px-5 py-4"><span className={`inline-flex rounded-full border px-2 py-1 text-[10px] uppercase tracking-wider font-sans ${statusClass(member.status)}`}>{label(member.status)}</span></td><td className="px-5 py-4 text-[#8191a2] font-sans text-xs">{dateLabel(member.join_date)}</td><td className="px-5 py-4 text-right"><button onClick={() => setEditing(member)} className="border border-[#243444] text-[#8191a2] hover:text-[#f5ead6] rounded-lg px-3 py-1.5 font-sans text-xs">Edit</button></td></tr>)}{!visibleMembers.length && <tr><td colSpan="6" className="px-5 py-14 text-center text-[#718397] font-sans text-sm">No member records match these filters.</td></tr>}</tbody></table></div><Pagination page={page} pageSize={pageSize} total={visibleMembers.length} onPage={setPage} label="members" /></section>
      </main>
    </div>
  );
}
