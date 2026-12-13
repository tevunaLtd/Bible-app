import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import ShemaBrand from '../components/ShemaBrand';
import Pagination from '../components/Pagination';

const CARD = 'bg-[#101f2e] border border-[#1e3050] rounded-2xl';

function dateTime(value) {
  if (!value) return '—';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

function metadata(value) {
  if (!value) return '';
  if (typeof value === 'string') {
    try { return JSON.stringify(JSON.parse(value)); } catch { return value; }
  }
  return JSON.stringify(value);
}

export default function AuditLogPage() {
  const { profile, signOut } = useAuth();
  const [logs, setLogs] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 25;

  async function load() {
    setLoading(true);
    const result = await supabase.from('activity_logs').select('*').order('created_at', { ascending: false }).limit(250);
    setLogs(result.data || []);
    setError(result.error?.message || '');
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return logs;
    return logs.filter(item => [item.action, item.entity_type, item.entity_id, item.actor_id, metadata(item.metadata_json)].some(value => String(value || '').toLowerCase().includes(query)));
  }, [logs, search]);
  const pagedLogs = useMemo(() => visible.slice((page - 1) * pageSize, page * pageSize), [visible, page]);
  useEffect(() => { setPage(1); }, [search]);

  return (
    <div className="min-h-screen bg-[#07111b] text-[#f5ead6]">
      <header className="bg-[#0b1825] border-b border-[#1e3050] px-6 py-3 flex items-center gap-4 sticky top-0 z-20">
        <ShemaBrand size="sm" />
        <span className="h-5 w-px bg-[#243444]" />
        <div><p className="font-serif text-[#f5ead6] text-lg">Audit history</p><p className="text-[#5a6a7a] font-sans text-[10px] uppercase tracking-[0.2em]">Governance and operational accountability</p></div>
        <div className="ml-auto flex items-center gap-4"><Link to="/dashboard" className="text-[#8191a2] hover:text-[#f5ead6] font-sans text-sm">Dashboard</Link><Link to="/admin" className="text-[#8191a2] hover:text-[#f5ead6] font-sans text-sm">Admin</Link><button onClick={signOut} className="text-[#8191a2] hover:text-red-300 font-sans text-sm">Sign out</button></div>
      </header>
      <main className="max-w-[1450px] mx-auto p-5 lg:p-8 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4"><div><p className="text-[#d4af37] font-sans text-[10px] uppercase tracking-[0.3em]">Church management</p><h1 className="font-serif text-4xl mt-2">Who changed what?</h1><p className="text-[#718397] font-sans text-sm mt-2 max-w-3xl">A read-only trail of important create, update, and delete actions within your permitted church scope. Secrets and password values are never written here.</p></div><div className="flex items-center gap-3"><input value={search} onChange={event => setSearch(event.target.value)} className="bg-[#09131e] border border-[#243444] rounded-lg px-3 py-2 text-[#f5ead6] font-sans text-sm w-64" placeholder="Search activity…" /><button onClick={load} className="border border-[#243444] text-[#c8b89a] rounded-lg px-4 py-2 font-sans text-sm">Refresh</button></div></div>
        {error && <div className="rounded-xl border border-red-900 bg-red-950/50 text-red-200 px-4 py-3 font-sans text-sm">{error}</div>}
        <section className={`${CARD} overflow-hidden`}>
          <div className="px-5 py-4 border-b border-[#1e3050] flex items-center justify-between"><div><h2 className="font-serif text-2xl">Activity trail</h2><p className="text-[#718397] font-sans text-xs mt-1">{loading ? 'Loading…' : `${visible.length} record${visible.length === 1 ? '' : 's'}`}</p></div><span className="text-[#5a6a7a] font-sans text-xs">Newest first</span></div>
          <div className="overflow-x-auto"><table className="w-full text-left"><thead className="bg-[#0b1825] text-[#718397] font-sans text-[10px] uppercase tracking-wider"><tr><th className="px-5 py-3">Action</th><th className="px-5 py-3">Entity</th><th className="px-5 py-3">Actor</th><th className="px-5 py-3">Details</th><th className="px-5 py-3">When</th></tr></thead><tbody>{pagedLogs.map(item => <tr key={item.id} className="border-t border-[#15283a] hover:bg-[#102133]"><td className="px-5 py-4 text-[#f5ead6] font-sans text-sm">{item.action}</td><td className="px-5 py-4 text-[#c8b89a] font-sans text-xs">{item.entity_type || '—'}<br /><span className="text-[#5a6a7a]">{item.entity_id || 'No record id'}</span></td><td className="px-5 py-4 text-[#8191a2] font-sans text-xs">{item.actor_id || 'System'}</td><td className="px-5 py-4 text-[#8191a2] font-mono text-[11px] max-w-[360px] break-all">{metadata(item.metadata_json) || '—'}</td><td className="px-5 py-4 text-[#8191a2] font-sans text-xs whitespace-nowrap">{dateTime(item.created_at)}</td></tr>)}</tbody></table></div>
          {!loading && !visible.length && <p className="px-5 py-14 text-center text-[#718397] font-sans text-sm">No audit records match this view.</p>}
          <Pagination page={page} pageSize={pageSize} total={visible.length} onPage={setPage} label="audit records" />
        </section>
        <p className="text-[#5a6a7a] font-sans text-xs">Signed in as {profile?.full_name || profile?.role || 'user'}. Audit access follows your church and role permissions.</p>
      </main>
    </div>
  );
}
