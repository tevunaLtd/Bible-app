import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';

const CARD = 'rounded-2xl border border-[#1e3050] bg-[#0d1b2a]';
const INPUT = 'rounded-lg border border-[#29445A] bg-[#0a1622] px-3 py-2.5 text-sm text-[#F3F5F8] outline-none focus:border-[#13D9EA]';

function Metric({ label, value, detail }) {
  return <div className={`${CARD} p-5`}><p className="text-[10px] uppercase tracking-[0.18em] text-[#718397]">{label}</p><p className="mt-3 text-3xl font-semibold text-[#8BD6E8]">{Number(value || 0).toLocaleString()}</p><p className="mt-1 text-xs text-[#718397]">{detail}</p></div>;
}

export default function OrganisationChurchesPage() {
  const navigate = useNavigate();
  const { activeWorkspace, workspaces, switchWorkspace } = useAuth();
  const [churches, setChurches] = useState([]); const [branches, setBranches] = useState([]); const [members, setMembers] = useState([]); const [administrators, setAdministrators] = useState([]);
  const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [query, setQuery] = useState(''); const [country, setCountry] = useState(''); const [region, setRegion] = useState(''); const [status, setStatus] = useState(''); const [page, setPage] = useState(1);
  const pageSize = 10;

  async function load() {
    if (activeWorkspace?.type !== 'organisation') return;
    setLoading(true); setError('');
    const organisationId = activeWorkspace.organisation_id;
    const results = await Promise.all([
      supabase.from('churches').select('*').eq('org_id', organisationId).order('name'),
      supabase.from('church_branches').select('*').order('name'),
      supabase.from('church_members').select('*').order('created_at', { ascending: false }),
      supabase.from('profiles').select('*').eq('org_id', organisationId).order('created_at', { ascending: false }),
    ]);
    const failed = results.find(result => result.error); if (failed) setError(failed.error.message);
    setChurches(results[0].data || []); setBranches(results[1].data || []); setMembers(results[2].data || []); setAdministrators(results[3].data || []); setLoading(false);
  }
  useEffect(() => { load(); }, [activeWorkspace?.id]);

  const countries = useMemo(() => [...new Set(churches.map(church => church.country).filter(Boolean))].sort(), [churches]);
  const regions = useMemo(() => [...new Set(churches.map(church => church.region).filter(Boolean))].sort(), [churches]);
  const rows = useMemo(() => churches.filter(church => { const haystack = [church.name, church.slug, church.country, church.region, church.city].filter(Boolean).join(' ').toLowerCase(); return (!query || haystack.includes(query.toLowerCase())) && (!country || church.country === country) && (!region || church.region === region) && (!status || church.platform_status === status); }), [churches, query, country, region, status]);
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize)); const paged = rows.slice((page - 1) * pageSize, page * pageSize); const activeCount = churches.filter(church => church.platform_status === 'active').length;
  const branchesFor = churchId => branches.filter(branch => branch.church_id === churchId); const membersFor = churchId => members.filter(member => member.church_id === churchId); const administratorsFor = churchId => administrators.filter(admin => admin.church_id === churchId);
  useEffect(() => setPage(1), [query, country, region, status]);

  async function openChurch(church) {
    const workspace = workspaces.find(item => item.type === 'church' && item.church_id === church.id);
    if (!workspace) { setError('This church workspace is not available to your account.'); return; }
    const result = await switchWorkspace(workspace.id); if (result.error) setError(result.error.message); else navigate('/church');
  }

  if (loading) return <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center text-[#8BD6E8]">Loading churches…</div>;
  return <div className="mx-auto max-w-[1700px] space-y-7 p-6 lg:p-8">
    <div className="flex flex-wrap items-end gap-4"><div className="mr-auto"><p className="text-[10px] uppercase tracking-[0.24em] text-[#13D9EA]">Organisation management</p><h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#F3F5F8]">Churches</h1><p className="mt-1 text-sm text-[#7F91A3]">Manage churches registered under this organisation.</p></div><Link to="/setup?mode=church" className="rounded-lg bg-[#13D9EA] px-4 py-2.5 text-sm font-semibold text-[#06202A]">+ Register Church</Link></div>
    <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"><Metric label="Total churches" value={churches.length} detail="Registered under this organisation" /><Metric label="Active churches" value={activeCount} detail="Currently operational" /><Metric label="Inactive churches" value={churches.length - activeCount} detail="Require attention" /><Metric label="Total branches" value={branches.length} detail="Across all churches" /></section>
    {error && <div className="rounded-xl border border-red-900 bg-red-950/50 px-4 py-3 text-sm text-red-100">{error}</div>}
    <section className={`${CARD} p-4`}><div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_180px_180px_160px]"><input className={INPUT} placeholder="Search church, city or country…" value={query} onChange={event => setQuery(event.target.value)} /><select className={INPUT} value={country} onChange={event => setCountry(event.target.value)}><option value="">All countries</option>{countries.map(item => <option key={item} value={item}>{item}</option>)}</select><select className={INPUT} value={region} onChange={event => setRegion(event.target.value)}><option value="">All regions</option>{regions.map(item => <option key={item} value={item}>{item}</option>)}</select><select className={INPUT} value={status} onChange={event => setStatus(event.target.value)}><option value="">All statuses</option><option value="active">Active</option><option value="suspended">Inactive</option></select></div></section>
    <section className={`${CARD} overflow-hidden`}><div className="flex items-center gap-3 border-b border-[#1e3050] px-5 py-4"><h2 className="mr-auto font-semibold text-[#F3F5F8]">{rows.length} church{rows.length === 1 ? '' : 'es'} found</h2><span className="text-xs text-[#718397]">Page {page} of {pageCount}</span></div><div className="hidden grid-cols-5 gap-3 border-b border-[#1e3050] px-5 py-3 text-[10px] uppercase tracking-[0.16em] text-[#718397] md:grid"><span>Church</span><span>Location</span><span>Branches</span><span>Members</span><span>Actions</span></div>{paged.map(church => <div key={church.id} className="grid gap-3 border-b border-[#16283B] px-5 py-4 last:border-0 md:grid-cols-5 md:items-center"><div className="min-w-0"><p className="truncate font-semibold text-[#F3F5F8]">{church.name}</p><p className="mt-1 truncate text-xs text-[#718397]">{church.slug} · created {church.created_at ? new Date(church.created_at).toLocaleDateString() : '—'}</p></div><p className="min-w-0 truncate text-sm text-[#AFC2D0]">{[church.city, church.region, church.country].filter(Boolean).join(', ') || 'Not configured'}</p><p className="text-sm text-[#AFC2D0]">{branchesFor(church.id).length}</p><p className="text-sm text-[#AFC2D0]">{membersFor(church.id).length}</p><div className="flex min-w-0 flex-wrap items-center gap-2"><span className={`rounded-full border px-2 py-1 text-[10px] capitalize ${church.platform_status === 'active' ? 'border-green-900 text-green-300' : 'border-amber-900 text-amber-300'}`}>{church.platform_status}</span><button type="button" onClick={() => openChurch(church)} className="text-xs font-semibold text-[#13D9EA]">Open →</button><Link to={`/organisation/churches/${church.id}`} className="text-xs text-[#AFC2D0] hover:text-[#F3F5F8]">Details</Link></div><p className="text-xs text-[#718397] md:hidden">{administratorsFor(church.id).length} assigned administrator{administratorsFor(church.id).length === 1 ? '' : 's'}</p></div>)}{!paged.length && <div className="px-5 py-14 text-center"><p className="text-[#D8E4EC]">{churches.length ? 'No churches match these filters.' : 'No churches have been registered yet.'}</p><p className="mt-2 text-sm text-[#718397]">{churches.length ? 'Try clearing a filter or changing the search.' : 'Register the first church under this organisation to begin managing ministry operations.'}</p></div>}<div className="flex items-center justify-between border-t border-[#1e3050] px-5 py-4"><p className="text-xs text-[#718397]">Showing {paged.length} of {rows.length}</p><div className="flex gap-2"><button type="button" disabled={page === 1} onClick={() => setPage(current => current - 1)} className="rounded-lg border border-[#29445A] px-3 py-2 text-xs text-[#AFC2D0] disabled:opacity-40">Previous</button><button type="button" disabled={page >= pageCount} onClick={() => setPage(current => current + 1)} className="rounded-lg border border-[#29445A] px-3 py-2 text-xs text-[#AFC2D0] disabled:opacity-40">Next</button></div></div></section>
  </div>;
}
