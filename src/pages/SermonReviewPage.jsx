import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { exportSessionText } from '../lib/bibleApi';
import ShemaBrand from '../components/ShemaBrand';
import Pagination from '../components/Pagination';

const ROLES = ['super_admin', 'org_admin', 'church_admin', 'branch_admin', 'sermon_editor'];
const STATUSES = ['draft', 'in_review', 'published', 'archived'];
const INPUT = 'w-full bg-[#0d1b2a] border border-[#243444] rounded-lg px-3 py-2.5 text-[#f5ead6] font-sans text-sm placeholder-[#3a4a5a] focus:outline-none focus:border-[#d4af37]';
const CARD = 'bg-[#0d1b2a] border border-[#1e3050] rounded-2xl';

function label(value) { return String(value || '').replaceAll('_', ' '); }
function statusClass(status) {
  if (status === 'published') return 'text-green-300 bg-green-950/50 border-green-900';
  if (status === 'in_review') return 'text-amber-300 bg-amber-950/50 border-amber-900';
  if (status === 'archived') return 'text-[#9aabbc] bg-[#152333] border-[#243444]';
  return 'text-[#c8b89a] bg-[#2a2412] border-[#8b6d1d]';
}

function dateLabel(value, options = { day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!value) return '—';
  const date = new Date(String(value).replace(' ', 'T'));
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(undefined, options);
}

export default function SermonReviewPage() {
  const { profile, activeWorkspace, church, branch, signOut } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [sermons, setSermons] = useState([]);
  const [selected, setSelected] = useState(null);
  const [verses, setVerses] = useState([]);
  const [profiles, setProfiles] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);
  const [page, setPage] = useState(1);
  const pageSize = 25;

  useEffect(() => { if (profile && !ROLES.includes(profile.role) && activeWorkspace?.type !== 'organisation') navigate('/operator', { replace: true }); }, [profile, navigate, activeWorkspace?.type]);

  async function load() {
    setLoading(true);
    const [sermonResult, profileResult] = await Promise.all([
      supabase.from('sermons').select('*, sermon_verses(count)').order('sermon_date', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('profiles').select('*').order('full_name'),
    ]);
    if (sermonResult.error) setNotice({ type: 'error', message: sermonResult.error.message });
    setSermons(sermonResult.data || []); setProfiles(profileResult.data || []); setLoading(false);
  }
  useEffect(() => { if (profile) load(); }, [profile?.id]);

  const profileById = useMemo(() => new Map(profiles.map(item => [item.id, item])), [profiles]);
  const visible = useMemo(() => { const needle = search.trim().toLowerCase(); return sermons.filter(sermon => { const text = `${sermon.title} ${sermon.preacher || ''} ${sermon.notes || ''}`.toLowerCase(); return (!needle || text.includes(needle)) && (statusFilter === 'all' || sermon.status === statusFilter); }); }, [sermons, search, statusFilter]);
  const pagedSermons = visible.slice((page - 1) * pageSize, page * pageSize);
  useEffect(() => { setPage(1); }, [search, statusFilter]);

  async function selectSermon(sermon) {
    setSelected(sermon);
    const { data } = await supabase.from('sermon_verses').select('*').eq('sermon_id', sermon.id).order('displayed_at');
    setVerses(data || []);
  }

  async function saveSermon(event) {
    event.preventDefault();
    if (!selected) return;
    setSaving(true); setNotice(null);
    const { error } = await supabase.from('sermons').update({ title: selected.title, preacher: selected.preacher || null, sermon_date: selected.sermon_date, notes: selected.notes || null, status: selected.status }).eq('id', selected.id);
    if (error) setNotice({ type: 'error', message: error.message });
    else { setNotice({ type: 'success', message: 'Sermon workflow status saved.' }); await load(); setSelected(current => ({ ...current, status: selected.status })); }
    setSaving(false);
  }

  function exportVerses() { exportSessionText(verses.map(verse => ({ ...verse, text: verse.verse_text, timestamp: verse.displayed_at }))); }
  function update(key, value) { setSelected(current => ({ ...current, [key]: value })); }

  if (loading) return <div className="min-h-screen bg-[#07111b] flex flex-col items-center justify-center gap-3"><ShemaBrand size="md" /><span className="text-[#d4af37] font-serif text-xl animate-pulse">Loading sermon review…</span></div>;

  return (
    <div className="min-h-screen bg-[#07111b] text-[#f5ead6] flex flex-col"><header className="bg-[#0b1825] border-b border-[#1e3050] px-6 py-3 flex items-center gap-4"><ShemaBrand size="sm" /><span className="h-5 w-px bg-[#243444]" /><div><p className="font-serif text-[#f5ead6] text-lg">Sermon Review</p><p className="text-[#5a6a7a] font-sans text-[10px] uppercase tracking-[0.2em]">Archive workflow{church ? ` · ${church.name}` : ''}{branch ? ` · ${branch.name}` : ''}</p></div><div className="ml-auto flex items-center gap-4"><Link to="/dashboard" className="text-[#8191a2] hover:text-[#f5ead6] font-sans text-sm">Dashboard</Link><Link to="/archive" className="text-[#8191a2] hover:text-[#f5ead6] font-sans text-sm">Archive</Link><Link to="/admin" className="text-[#8191a2] hover:text-[#f5ead6] font-sans text-sm">Admin</Link><button onClick={signOut} className="text-[#8191a2] hover:text-red-300 font-sans text-sm">Sign out</button></div></header>
      <main className="flex-1 max-w-[1500px] w-full mx-auto p-5 lg:p-8 space-y-5">{notice && <div className={`rounded-xl border px-4 py-3 font-sans text-sm ${notice.type === 'error' ? 'border-red-900 bg-red-950/50 text-red-200' : 'border-green-900 bg-green-950/50 text-green-200'}`}>{notice.message}</div>}<div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4"><div><p className="text-[#d4af37] font-sans text-[10px] uppercase tracking-[0.3em]">Content operations</p><h1 className="font-serif text-4xl mt-2">Review and publish sermons</h1><p className="text-[#718397] font-sans text-sm mt-2">Turn live service records into clean, approved archive content.</p></div><div className="flex gap-3"><input className={`${INPUT} w-64`} value={search} onChange={event => setSearch(event.target.value)} placeholder="Search sermons" /><select className={`${INPUT} w-40`} value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option value="all">All statuses</option>{STATUSES.map(status => <option key={status} value={status}>{label(status)}</option>)}</select></div></div><div className="grid gap-5 lg:grid-cols-[360px_1fr]"><section className={`${CARD} overflow-hidden`}><div className="px-5 py-4 border-b border-[#1e3050]"><p className="text-[#718397] font-sans text-xs">{visible.length} sermon{visible.length === 1 ? '' : 's'} in view</p></div><div className="max-h-[680px] overflow-y-auto">{pagedSermons.map(sermon => { const count = sermon.sermon_verses?.[0]?.count ?? 0; return <button key={sermon.id} onClick={() => selectSermon(sermon)} className={`w-full text-left px-5 py-4 border-b border-[#15283a] hover:bg-[#102133] ${selected?.id === sermon.id ? 'bg-[#11283b] border-l-2 border-l-[#d4af37]' : 'border-l-2 border-l-transparent'}`}><div className="flex items-start justify-between gap-3"><p className="text-[#f5ead6] font-sans text-sm font-medium truncate">{sermon.title}</p><span className={`shrink-0 rounded-full border px-2 py-1 text-[9px] uppercase tracking-wider font-sans ${statusClass(sermon.status)}`}>{label(sermon.status)}</span></div><p className="text-[#8191a2] font-sans text-xs mt-2">{dateLabel(sermon.sermon_date)} · {count} verse{count === 1 ? '' : 's'}</p><p className="text-[#5a6a7a] font-sans text-xs mt-1">{sermon.preacher || 'No preacher assigned'}</p></button>; })}{!visible.length && <p className="px-5 py-12 text-center text-[#718397] font-sans text-sm">No sermons match these filters.</p>}</div><Pagination page={page} pageSize={pageSize} total={visible.length} onPage={setPage} label="sermons" /></section><section className={`${CARD} p-6`}>{!selected ? <div className="h-full min-h-96 flex items-center justify-center text-[#718397] font-serif italic">Select a sermon to review.</div> : <><div className="flex items-start justify-between gap-4 mb-6"><div><p className="text-[#d4af37] font-sans text-[10px] uppercase tracking-[0.22em]">Sermon record</p><h2 className="font-serif text-2xl mt-1">{selected.title}</h2><p className="text-[#718397] font-sans text-xs mt-2">{verses.length} recorded verse{verses.length === 1 ? '' : 's'} · Reviewed by {profileById.get(selected.reviewed_by)?.full_name || (selected.reviewed_by ? 'assigned reviewer' : 'not yet reviewed')}</p></div><span className={`rounded-full border px-3 py-1.5 text-[10px] uppercase tracking-wider font-sans ${statusClass(selected.status)}`}>{label(selected.status)}</span></div><form onSubmit={saveSermon} className="space-y-4"><div className="grid gap-4 md:grid-cols-3"><label className="block text-[#c8b89a] font-sans text-xs">Title<input className={`${INPUT} mt-1`} value={selected.title || ''} onChange={event => update('title', event.target.value)} required /></label><label className="block text-[#c8b89a] font-sans text-xs">Preacher<input className={`${INPUT} mt-1`} value={selected.preacher || ''} onChange={event => update('preacher', event.target.value)} /></label><label className="block text-[#c8b89a] font-sans text-xs">Sermon date<input type="date" className={`${INPUT} mt-1`} value={selected.sermon_date || ''} onChange={event => update('sermon_date', event.target.value)} required /></label></div><label className="block text-[#c8b89a] font-sans text-xs">Workflow status<select className={`${INPUT} mt-1`} value={selected.status || 'draft'} onChange={event => update('status', event.target.value)}>{STATUSES.map(status => <option key={status} value={status}>{label(status)}</option>)}</select></label><label className="block text-[#c8b89a] font-sans text-xs">Review notes<textarea className={`${INPUT} mt-1 min-h-36`} value={selected.notes || ''} onChange={event => update('notes', event.target.value)} placeholder="Add context, corrections, or publication notes" /></label><div className="flex flex-wrap gap-3"><button type="submit" disabled={saving} className="bg-[#d4af37] text-[#07111b] rounded-lg px-5 py-2.5 font-sans font-semibold text-sm disabled:opacity-50">{saving ? 'Saving…' : 'Save review'}</button>{verses.length > 0 && <button type="button" onClick={exportVerses} className="border border-[#243444] text-[#c8b89a] rounded-lg px-5 py-2.5 font-sans text-sm">Export verses</button>}</div></form><div className="mt-8 pt-6 border-t border-[#1e3050]"><p className="text-[#718397] font-sans text-[10px] uppercase tracking-wider mb-3">Recorded scripture</p>{verses.length === 0 ? <p className="text-[#718397] font-sans text-sm">No verses were recorded for this sermon.</p> : <div className="space-y-3">{verses.map(verse => <article key={verse.id} className="border border-[#1e3050] rounded-xl p-4"><div className="flex items-center justify-between gap-3"><span className="text-[#d4af37] font-sans font-semibold text-sm">{verse.reference}</span><span className="text-[#718397] font-sans text-xs">{verse.translation_name}</span></div><p className="text-[#c8b89a] font-serif leading-relaxed mt-2">{verse.verse_text}</p></article>)}</div>}</div></>}</section></div></main></div>
  );
}
