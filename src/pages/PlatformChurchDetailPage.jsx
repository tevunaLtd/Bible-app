import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';

const CARD = 'bg-[#0d1b2a] border border-[#1e3050] rounded-2xl';

export default function PlatformChurchDetailPage() {
  const { churchId } = useParams(); const navigate = useNavigate(); const { switchWorkspace } = useAuth();
  const [data, setData] = useState(null); const [error, setError] = useState('');
  useEffect(() => { supabase.platform.church(churchId).then(result => { if (result.error) setError(result.error.message); else setData(result.data); }); }, [churchId]);
  async function openWorkspace() { const result = await switchWorkspace(`church:${churchId}`); if (!result.error) navigate('/church'); }
  if (error) return <div className="rounded-xl border border-red-900 bg-red-950/50 p-5 text-red-200">{error}</div>;
  if (!data) return <div className="text-[#c8b89a]">Loading church details…</div>;
  const church = data.church;
  return <div className="space-y-6"><div className="flex flex-wrap items-end gap-3"><div className="mr-auto"><Link to="/platform/churches" className="text-sm text-[#d4af37]">← Churches</Link><h1 className="mt-2 font-serif text-3xl text-[#f5ead6]">{church.name}</h1><p className="mt-1 text-sm text-[#7f91a3]">{church.organisation_name} · {church.slug}</p></div><button onClick={openWorkspace} className="rounded-lg bg-[#d4af37] px-4 py-2 text-sm font-semibold text-[#0d1b2a]">Open read-only workspace</button></div><div className="grid gap-4 sm:grid-cols-3"><div className={`${CARD} p-5`}><p className="text-xs uppercase tracking-widest text-[#6a7a8a]">Members</p><p className="mt-2 text-3xl font-serif text-[#d4af37]">{Number(data.metrics.members).toLocaleString()}</p><p className="text-xs text-[#7f91a3]">{Number(data.metrics.active_members).toLocaleString()} active</p></div><div className={`${CARD} p-5`}><p className="text-xs uppercase tracking-widest text-[#6a7a8a]">Administrators</p><p className="mt-2 text-3xl font-serif text-[#d4af37]">{Number(data.metrics.administrators).toLocaleString()}</p></div><div className={`${CARD} p-5`}><p className="text-xs uppercase tracking-widest text-[#6a7a8a]">Subscription</p><p className="mt-2 text-xl font-serif text-[#c8b89a]">{data.subscription?.plan_name || 'Not configured'}</p><p className="text-xs text-[#7f91a3]">{data.subscription?.status || 'No subscription record'}</p></div></div><div className={`${CARD} overflow-hidden`}><div className="border-b border-[#1e3050] px-5 py-4"><h2 className="font-serif text-xl text-[#f5ead6]">Branches</h2></div><div className="divide-y divide-[#1e3050]">{data.branches.map(branch => <div key={branch.id} className="flex flex-wrap items-center gap-3 px-5 py-4"><div className="mr-auto"><p className="text-[#f5ead6]">{branch.name}</p><p className="text-xs text-[#7f91a3]">{branch.code || 'No code'} · {[branch.city, branch.region, branch.country].filter(Boolean).join(', ') || 'No location recorded'}</p></div><span className={branch.is_active ? 'text-emerald-300' : 'text-[#7f91a3]'}>{branch.is_active ? 'Active' : 'Inactive'}</span></div>)}{!data.branches.length && <p className="px-5 py-8 text-center text-[#6a7a8a]">No branches recorded.</p>}</div></div></div>;
}
