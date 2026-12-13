import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import ShemaBrand from '../components/ShemaBrand';
import Pagination from '../components/Pagination';

const ROLES = ['super_admin', 'org_admin', 'church_admin', 'branch_admin', 'pastor'];
const TYPES = ['general', 'prayer', 'pastoral_visit', 'counselling', 'benevolence', 'membership', 'facility', 'other'];
const STATUSES = ['new', 'in_review', 'in_progress', 'resolved', 'rejected'];
const PRIORITIES = ['low', 'normal', 'high', 'urgent'];
const INPUT = 'w-full bg-[#0d1b2a] border border-[#243444] rounded-lg px-3 py-2.5 text-[#f5ead6] font-sans text-sm focus:outline-none focus:border-[#d4af37]';
const LABEL = 'block text-[#c8b89a] font-sans text-xs mb-1';
const CARD = 'bg-[#0d1b2a] border border-[#1e3050] rounded-2xl';

function label(value) { return String(value || '').replaceAll('_', ' '); }
function fullName(member) { return ((member?.first_name || '') + ' ' + (member?.last_name || '')).trim(); }

export default function RequestsPage() {
  const { profile, activeWorkspace, signOut } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [requests, setRequests] = useState([]);
  const [members, setMembers] = useState([]);
  const [churches, setChurches] = useState([]);
  const [branches, setBranches] = useState([]);
  const [churchFilter, setChurchFilter] = useState('all');
  const [branchFilter, setBranchFilter] = useState('all');
  const [formChurchId, setFormChurchId] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 25;
  const isOrganisation = activeWorkspace?.type === 'organisation';

  useEffect(() => {
    if (profile && !ROLES.includes(profile.role) && activeWorkspace?.type !== 'organisation') navigate('/operator', { replace: true });
  }, [profile, navigate, activeWorkspace?.type]);

  async function load() {
    setLoading(true);
    const results = await Promise.all([
      supabase.from('member_requests').select('*').order('created_at', { ascending: false }),
      supabase.from('church_members').select('*').order('last_name'),
      supabase.from('churches').select('*').order('name'),
      supabase.from('church_branches').select('*').order('name'),
    ]);
    const failed = results.find(item => item.error);
    if (failed) setError(failed.error.message);
    setRequests(results[0].data || []);
    setMembers(results[1].data || []);
    const nextChurches = results[2].data || [];
    setChurches(nextChurches);
    setBranches(results[3].data || []);
    setFormChurchId(current => current || activeWorkspace?.church_id || profile?.church_id || nextChurches[0]?.id || '');
    setLoading(false);
  }

  useEffect(() => { if (profile) load(); }, [profile?.id, activeWorkspace?.id]);

  const memberById = useMemo(() => new Map(members.map(item => [item.id, item])), [members]);
  const churchById = useMemo(() => new Map(churches.map(item => [item.id, item])), [churches]);
  const visible = useMemo(() => requests.filter(item => (
    (churchFilter === 'all' || item.church_id === churchFilter) &&
    (branchFilter === 'all' || item.branch_id === branchFilter) &&
    (statusFilter === 'all' || item.status === statusFilter)
  )), [requests, churchFilter, branchFilter, statusFilter]);
  const pagedVisible = visible.slice((page - 1) * pageSize, page * pageSize);
  const selectableBranches = branches.filter(item => churchFilter === 'all' || item.church_id === churchFilter);
  const formBranches = branches.filter(item => item.church_id === formChurchId);
  const churchMembers = members.filter(item => item.church_id === formChurchId && item.status !== 'inactive');

  useEffect(() => { setPage(1); }, [churchFilter, branchFilter, statusFilter]);

  async function addRequest(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const targetChurchId = form.get('church_id') || formChurchId;
    const result = await supabase.from('member_requests').insert({
      church_id: targetChurchId,
      branch_id: form.get('branch_id') || null,
      member_id: form.get('member_id') || null,
      request_type: form.get('request_type'),
      subject: form.get('subject'),
      details: form.get('details') || null,
      priority: form.get('priority'),
      status: 'new',
    });
    if (result.error) setError(result.error.message);
    else {
      event.currentTarget.reset();
      setFormChurchId(activeWorkspace?.church_id || churches[0]?.id || '');
      setShowForm(false);
      setNotice('Member request created.');
      load();
    }
  }

  async function updateStatus(id, status) {
    const result = await supabase.from('member_requests').update({
      status,
      resolved_at: status === 'resolved' ? new Date().toISOString().slice(0, 19).replace('T', ' ') : null,
    }).eq('id', id);
    if (result.error) setError(result.error.message);
    else { setNotice('Request status updated.'); load(); }
  }

  if (loading) return <div className="min-h-screen bg-[#07111b] flex items-center justify-center"><ShemaBrand size="md" /></div>;

  return <div className="min-h-screen bg-[#07111b] text-[#f5ead6]">
    <header className="bg-[#0b1825] border-b border-[#1e3050] px-6 py-3 flex items-center gap-4 sticky top-0 z-20">
      <ShemaBrand size="sm" /><span className="h-5 w-px bg-[#243444]" />
      <div><p className="font-serif text-lg">Member requests</p><p className="text-[#5a6a7a] font-sans text-[10px] uppercase tracking-[0.2em]">Communication desk</p></div>
      <div className="ml-auto flex items-center gap-4"><Link to="/dashboard" className="text-[#8191a2] hover:text-[#f5ead6] font-sans text-sm">Dashboard</Link><Link to="/members" className="text-[#8191a2] hover:text-[#f5ead6] font-sans text-sm">Members</Link><Link to="/attendance" className="text-[#8191a2] hover:text-[#f5ead6] font-sans text-sm">Attendance</Link><button onClick={signOut} className="text-[#8191a2] hover:text-red-300 font-sans text-sm">Sign out</button></div>
    </header>
    <main className="max-w-[1450px] mx-auto p-5 lg:p-8 space-y-6">
      {(error || notice) && <div className={CARD + ' px-4 py-3 font-sans text-sm ' + (error ? 'border-red-900 bg-red-950/50 text-red-200' : 'border-green-900 bg-green-950/50 text-green-200')}>{error || notice}</div>}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4"><div><p className="text-[#d4af37] font-sans text-[10px] uppercase tracking-[0.3em]">{isOrganisation ? 'Organisation management' : 'Church management'}</p><h1 className="font-serif text-4xl mt-2">{isOrganisation ? 'Requests across your churches' : 'Member service requests'}</h1><p className="text-[#718397] font-sans text-sm mt-2">Receive, assign, and resolve requests from the church community.</p></div><button onClick={() => setShowForm(!showForm)} className="bg-[#d4af37] text-[#07111b] rounded-lg px-5 py-2.5 font-sans font-semibold text-sm">+ New request</button></div>
      <section className={CARD + ' p-5 grid gap-3 md:grid-cols-3'}><label className={LABEL}>Church<select className={INPUT + ' mt-1'} value={churchFilter} onChange={event => { setChurchFilter(event.target.value); setBranchFilter('all'); }}><option value="all">All churches</option>{churches.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label className={LABEL}>Branch<select className={INPUT + ' mt-1'} value={branchFilter} onChange={event => setBranchFilter(event.target.value)}><option value="all">All branches</option>{selectableBranches.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label className={LABEL}>Status<select className={INPUT + ' mt-1'} value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option value="all">All statuses</option>{STATUSES.map(value => <option key={value} value={value}>{label(value)}</option>)}</select></label></section>
      {showForm && <form onSubmit={addRequest} className={CARD + ' p-6 space-y-4'}><h2 className="font-serif text-2xl">Create member request</h2><div className="grid gap-4 md:grid-cols-3"><label className={LABEL}>Church<select name="church_id" className={INPUT + ' mt-1'} value={formChurchId} onChange={event => setFormChurchId(event.target.value)} required><option value="">Choose church</option>{churches.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label className={LABEL}>Member<select name="member_id" className={INPUT + ' mt-1'}><option value="">Unlinked request</option>{churchMembers.map(item => <option key={item.id} value={item.id}>{fullName(item)}</option>)}</select></label><label className={LABEL}>Type<select name="request_type" className={INPUT + ' mt-1'}>{TYPES.map(value => <option key={value} value={value}>{label(value)}</option>)}</select></label></div><div className="grid gap-4 md:grid-cols-2"><label className={LABEL}>Priority<select name="priority" className={INPUT + ' mt-1'} defaultValue="normal">{PRIORITIES.map(value => <option key={value} value={value}>{label(value)}</option>)}</select></label><label className={LABEL}>Branch<select name="branch_id" className={INPUT + ' mt-1'}><option value="">Main church / no branch</option>{formBranches.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label></div><input name="subject" className={INPUT} placeholder="Request subject" required /><textarea name="details" className={INPUT + ' min-h-24'} placeholder="Request details" /><button className="bg-[#d4af37] text-[#07111b] rounded-lg px-5 py-2.5 font-sans font-semibold text-sm">Save request</button></form>}
      <section className={CARD + ' overflow-hidden'}><div className="px-5 py-4 border-b border-[#1e3050]"><h2 className="font-serif text-xl">Request queue</h2><p className="text-[#718397] font-sans text-xs mt-1">{visible.length} request{visible.length === 1 ? '' : 's'} in this view</p></div>{pagedVisible.map(item => <div key={item.id} className="border-b border-[#15283a] px-5 py-4 flex flex-col lg:flex-row lg:items-center gap-3"><div className="mr-auto"><p className="text-[#f5ead6] font-sans text-sm font-medium">{item.subject}</p><p className="text-[#c8b89a] font-sans text-xs mt-1">{item.member_id ? fullName(memberById.get(item.member_id)) : 'Unlinked requester'} · {label(item.request_type)} · {label(item.priority)} priority</p><p className="text-[#718397] font-sans text-xs mt-1">{churchById.get(item.church_id)?.name || '—'}{item.branch_id ? ` · ${branches.find(branch => branch.id === item.branch_id)?.name || 'Branch'}` : ''} · {item.details || 'No details provided'}</p></div><select className="bg-[#152333] border border-[#243444] rounded-lg px-2 py-2 text-[#c8b89a] font-sans text-xs" value={item.status} onChange={event => updateStatus(item.id, event.target.value)}>{STATUSES.map(value => <option key={value} value={value}>{label(value)}</option>)}</select></div>)}{!visible.length && <p className="px-5 py-14 text-center text-[#718397] font-sans text-sm">No requests match this view.</p>}{visible.length > 0 && <Pagination page={page} pageSize={pageSize} total={visible.length} onPage={setPage} label="requests" />}</section>
    </main>
  </div>;
}
