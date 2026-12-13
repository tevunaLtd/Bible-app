import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';

const CARD = 'rounded-2xl border border-[#1e3050] bg-[#0d1b2a]';

export default function OrganisationChurchDetailsPage() {
  const { churchId } = useParams();
  const navigate = useNavigate();
  const { activeWorkspace, workspaces, switchWorkspace } = useAuth();
  const [church, setChurch] = useState(null);
  const [branches, setBranches] = useState([]);
  const [administrators, setAdministrators] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function load() {
    setLoading(true); setError('');
    const [churchResult, branchResult, profileResult] = await Promise.all([
      supabase.from('churches').select('*').eq('id', churchId).maybeSingle(),
      supabase.from('church_branches').select('*').eq('church_id', churchId).order('name'),
      supabase.from('profiles').select('*').eq('church_id', churchId).order('created_at'),
    ]);
    const failed = [churchResult, branchResult, profileResult].find(result => result.error);
    if (failed) setError(failed.error.message);
    setChurch(churchResult.data || null); setBranches(branchResult.data || []); setAdministrators(profileResult.data || []); setLoading(false);
  }
  useEffect(() => { if (activeWorkspace?.type === 'organisation') load(); }, [activeWorkspace?.id, churchId]);

  async function openWorkspace() {
    const workspace = workspaces.find(item => item.type === 'church' && item.church_id === churchId);
    if (!workspace) return setError('This church workspace is not available to your account.');
    const result = await switchWorkspace(workspace.id);
    if (result.error) setError(result.error.message); else navigate('/church');
  }

  async function toggleStatus() {
    const next = church.platform_status === 'active' ? 'suspended' : 'active';
    const result = await supabase.from('churches').update({ platform_status: next }).eq('id', church.id);
    if (result.error) setError(result.error.message); else load();
  }

  if (loading) return <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center text-[#8BD6E8]">Loading church details…</div>;
  if (!church) return <div className="p-8"><div className="rounded-xl border border-red-900 bg-red-950/50 p-5 text-red-100">Church not found.</div></div>;
  return <div className="mx-auto max-w-[1500px] space-y-7 p-6 lg:p-8"><div className="flex flex-wrap items-end gap-4"><div className="mr-auto"><Link to="/organisation/churches" className="text-sm text-[#13D9EA]">← Churches</Link><p className="mt-4 text-[10px] uppercase tracking-[0.24em] text-[#13D9EA]">Church administration</p><h1 className="mt-2 text-3xl font-semibold text-[#F3F5F8]">{church.name}</h1><p className="mt-1 text-sm text-[#7F91A3]">{[church.city, church.region, church.country].filter(Boolean).join(', ') || 'Location not configured'}</p></div><div className="flex gap-3"><button onClick={openWorkspace} className="rounded-lg border border-[#13D9EA] px-4 py-2.5 text-sm font-semibold text-[#13D9EA]">Open church workspace →</button><button onClick={toggleStatus} className="rounded-lg border border-[#29445A] px-4 py-2.5 text-sm text-[#AFC2D0]">{church.platform_status === 'active' ? 'Suspend' : 'Activate'}</button></div></div>{error && <div className="rounded-xl border border-red-900 bg-red-950/50 px-4 py-3 text-sm text-red-100">{error}</div>}<section className="grid gap-4 sm:grid-cols-3"><div className={`${CARD} p-5`}><p className="text-[10px] uppercase tracking-[0.18em] text-[#718397]">Status</p><p className="mt-3 text-xl font-semibold capitalize text-[#8BD6E8]">{church.platform_status}</p><p className="mt-1 text-xs text-[#718397]">Tenant availability</p></div><div className={`${CARD} p-5`}><p className="text-[10px] uppercase tracking-[0.18em] text-[#718397]">Branches</p><p className="mt-3 text-3xl font-semibold text-[#8BD6E8]">{branches.length}</p><p className="mt-1 text-xs text-[#718397]">Locations under this church</p></div><div className={`${CARD} p-5`}><p className="text-[10px] uppercase tracking-[0.18em] text-[#718397]">Assigned administrators</p><p className="mt-3 text-3xl font-semibold text-[#8BD6E8]">{administrators.length}</p><p className="mt-1 text-xs text-[#718397]">Church-scoped profiles</p></div></section><div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]"><section className={`${CARD} overflow-hidden`}><div className="flex items-center gap-3 border-b border-[#1e3050] px-5 py-4"><h2 className="mr-auto text-lg font-semibold text-[#F3F5F8]">Branches</h2><Link to="/organisation/branches" className="text-xs text-[#13D9EA]">Manage branches →</Link></div>{branches.length ? branches.map(branch => <div key={branch.id} className="flex items-center gap-3 border-b border-[#16283B] px-5 py-4 last:border-0"><div className="mr-auto"><p className="font-semibold text-[#D8E4EC]">{branch.name}</p><p className="mt-1 text-xs text-[#718397]">{[branch.city, branch.region, branch.country].filter(Boolean).join(', ') || 'Location not configured'}{branch.code ? ` · ${branch.code}` : ''}</p></div><span className={`rounded-full border px-2 py-1 text-[10px] ${branch.is_active ? 'border-green-900 text-green-300' : 'border-amber-900 text-amber-300'}`}>{branch.is_active ? 'Active' : 'Inactive'}</span></div>) : <p className="p-6 text-sm text-[#718397]">No branches have been created for this church.</p>}</section><section className={`${CARD} p-5`}><h2 className="text-lg font-semibold text-[#F3F5F8]">Church profile</h2><div className="mt-5 space-y-4 text-sm"><div><p className="text-xs text-[#718397]">Contact email</p><p className="mt-1 text-[#D8E4EC]">{church.contact_email || 'Not configured'}</p></div><div><p className="text-xs text-[#718397]">Phone</p><p className="mt-1 text-[#D8E4EC]">{church.phone || 'Not configured'}</p></div><div><p className="text-xs text-[#718397]">Address</p><p className="mt-1 text-[#D8E4EC]">{church.address || 'Not configured'}</p></div><div><p className="text-xs text-[#718397]">Currency</p><p className="mt-1 text-[#D8E4EC]">{church.billing_currency || 'Not configured'}</p></div></div></section></div><section className={`${CARD} overflow-hidden`}><div className="border-b border-[#1e3050] px-5 py-4"><h2 className="text-lg font-semibold text-[#F3F5F8]">Church administrators</h2></div>{administrators.length ? administrators.map(admin => <div key={admin.id} className="flex items-center gap-3 border-b border-[#16283B] px-5 py-4 last:border-0"><div className="mr-auto"><p className="font-semibold text-[#D8E4EC]">{admin.full_name || 'Unnamed user'}</p><p className="mt-1 text-xs text-[#718397]">{admin.role}</p></div><span className="text-xs text-[#AFC2D0]">Church scoped</span></div>) : <p className="p-6 text-sm text-[#718397]">No church-scoped administrators are assigned yet.</p>}</section></div>;
}
