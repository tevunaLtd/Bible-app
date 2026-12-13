import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';

const CARD = 'bg-[#0d1b2a] border border-[#1e3050] rounded-2xl';
const INPUT = 'rounded-lg border border-[#243444] bg-[#09131e] px-3 py-2 text-sm text-[#f5ead6] outline-none focus:border-[#d4af37]';

function Status({ value }) { return <span className="rounded-full border border-[#243444] bg-[#152333] px-2 py-1 text-[10px] uppercase tracking-wider text-[#c8b89a]">{String(value || 'unknown').replaceAll('_', ' ')}</span>; }

export default function PlatformOrganisationsPage() {
  const [query, setQuery] = useState({ q: '', status: '' });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  async function load(page = 1) {
    setLoading(true); setError('');
    const result = await supabase.platform.organisations({ ...query, page });
    if (result.error) setError(result.error.message); else setData(result.data);
    setLoading(false);
  }
  useEffect(() => { load(); }, []);

  return <div className="mx-auto max-w-[1700px] space-y-6 p-6 lg:p-8">
    <section><p className="text-xs uppercase tracking-[0.25em] text-[#d4af37]">Platform directory</p><h1 className="mt-2 font-serif text-3xl text-[#f5ead6]">Organisations</h1><p className="mt-1 text-sm text-[#7f91a3]">Review every organisation registered on Shema and its tenant footprint.</p></section>
    <form onSubmit={event => { event.preventDefault(); load(); }} className={`${CARD} flex flex-wrap gap-3 p-4`}><input value={query.q} onChange={event => setQuery({ ...query, q: event.target.value })} placeholder="Search name or slug" className={`${INPUT} min-w-60 flex-1`} /><select value={query.status} onChange={event => setQuery({ ...query, status: event.target.value })} className={INPUT}><option value="">All statuses</option><option value="active">Active</option><option value="suspended">Suspended</option></select><button className="rounded-lg bg-[#d4af37] px-4 py-2 text-sm font-semibold text-[#0d1b2a]">Search</button></form>
    {error && <div className="rounded-xl border border-red-900 bg-red-950/50 p-4 text-sm text-red-200">{error}</div>}
    <div className={`${CARD} overflow-hidden`}><div className="border-b border-[#1e3050] px-5 py-4 text-sm text-[#7f91a3]">{loading ? 'Loading…' : `${Number(data?.total || 0).toLocaleString()} organisations`}</div><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="text-xs uppercase tracking-wider text-[#6a7a8a]"><tr><th className="px-5 py-3">Organisation</th><th className="px-5 py-3">Churches</th><th className="px-5 py-3">Active members</th><th className="px-5 py-3">Status</th><th className="px-5 py-3" /></tr></thead><tbody className="divide-y divide-[#1e3050]">{(data?.items || []).map(item => <tr key={item.id}><td className="px-5 py-4 text-[#f5ead6]">{item.name}<div className="text-xs text-[#6a7a8a]">{item.slug}</div></td><td className="px-5 py-4 text-[#c8b89a]">{Number(item.church_count || 0).toLocaleString()} <span className="text-xs text-[#6a7a8a]">({Number(item.active_church_count || 0)} active)</span></td><td className="px-5 py-4 text-[#c8b89a]">{Number(item.active_member_count || 0).toLocaleString()}</td><td className="px-5 py-4"><Status value={item.platform_status} /></td><td className="px-5 py-4 text-right"><Link to={`/platform/churches?organisation_id=${encodeURIComponent(item.id)}`} className="text-sm text-[#d4af37]">View churches →</Link></td></tr>)}{!loading && !data?.items?.length && <tr><td colSpan="5" className="px-5 py-10 text-center text-[#6a7a8a]">No organisations match this search.</td></tr>}</tbody></table></div><div className="flex items-center justify-between border-t border-[#1e3050] px-5 py-3 text-sm text-[#7f91a3]"><span>Page {data?.page || 1}</span><button disabled={!data || (data.page * data.page_size >= data.total)} onClick={() => load((data?.page || 1) + 1)} className="rounded-lg border border-[#243444] px-3 py-1.5 disabled:opacity-40">Next</button></div></div>
  </div>;
}
