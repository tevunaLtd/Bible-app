import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import ShemaBrand from '../components/ShemaBrand';
import { supabase } from '../lib/supabase';

const INPUT = 'w-full rounded-lg border border-[#2B3D50] bg-[#0B1723] px-3 py-2.5 text-sm text-[#E7EEF5] placeholder-[#607487] outline-none focus:border-[#83D3E7]';
const PRIMARY = '#83D3E7';

export default function HymnalsPage() {
  const { isLocalMode } = useAuth();
  const [hymnals, setHymnals] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [detail, setDetail] = useState(null);
  const [songs, setSongs] = useState([]);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState({ name: '', description: '', language_code: 'en' });
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = async () => {
    if (isLocalMode) return;
    setError('');
    const result = await supabase.voiceSongs.hymnals();
    if (result.error) setError(result.error.message);
    else {
      const data = result.data || [];
      setHymnals(data);
      if (!selectedId && data[0]) setSelectedId(data[0].id);
      if (selectedId && !data.some(item => item.id === selectedId)) setSelectedId(data[0]?.id || '');
    }
  };
  const loadDetail = async () => {
    if (!selectedId || isLocalMode) { setDetail(null); return; }
    const result = await supabase.voiceSongs.getHymnal(selectedId);
    if (result.error) setError(result.error.message); else { setDetail(result.data); setForm({ name: result.data.name, description: result.data.description || '', language_code: result.data.language_code || 'en' }); }
  };
  const searchSongs = async () => {
    if (isLocalMode) return;
    const result = await supabase.voiceSongs.list({ type: 'hymn', page: 1, page_size: 100, search });
    if (!result.error) setSongs(result.data?.data || []);
  };
  useEffect(() => { load(); }, [isLocalMode]);
  useEffect(() => { loadDetail(); }, [selectedId, isLocalMode]);
  useEffect(() => { const timer = setTimeout(searchSongs, 250); return () => clearTimeout(timer); }, [search, isLocalMode]);
  const memberIds = useMemo(() => new Set((detail?.songs || []).map(song => song.id)), [detail]);

  const saveHymnal = async event => {
    event.preventDefault();
    if (!form.name.trim()) return;
    setBusy(true); setError('');
    const result = editing ? await supabase.voiceSongs.updateHymnal(selectedId, form) : await supabase.voiceSongs.createHymnal(form);
    if (result.error) setError(result.error.message);
    else { setForm({ name: '', description: '', language_code: 'en' }); setEditing(false); if (!editing) setSelectedId(result.data?.id || ''); await load(); }
    setBusy(false);
  };
  const removeHymnal = async hymnal => {
    if (hymnal.is_global || !window.confirm(`Archive “${hymnal.name}”? Songs will remain in the library.`)) return;
    const result = await supabase.voiceSongs.archiveHymnal(hymnal.id);
    if (result.error) setError(result.error.message); else { setSelectedId(''); await load(); }
  };
  const addMember = async (song, number) => {
    if (!detail || !number.trim()) return;
    const result = await supabase.voiceSongs.addHymnalMember(detail.id, { song_id: song.id, hymn_number: number.trim() });
    if (result.error) setError(result.error.message); else await loadDetail();
  };
  const removeMember = async song => {
    const result = await supabase.voiceSongs.removeHymnalMember(detail.id, song.id);
    if (result.error) setError(result.error.message); else await loadDetail();
  };

  if (isLocalMode) return <div className="min-h-screen bg-[#08131F] p-8 text-[#E7EEF5]"><p className="text-sm text-[#8EA2B5]">Hymnal management requires the MySQL API mode.</p></div>;
  return <div className="min-h-screen bg-[#08131F] text-[#E7EEF5]"><header className="sticky top-0 z-20 border-b border-[#213448] bg-[#0D1925]/95 px-5 py-3 backdrop-blur lg:px-8"><div className="mx-auto flex max-w-[1600px] items-center gap-4"><ShemaBrand size="sm" /><span className="hidden text-[#42586D] sm:inline">/</span><div><p className="text-[10px] uppercase tracking-[0.22em] text-[#83D3E7]">Shema Voice</p><p className="text-xs text-[#8EA2B5]">Hymnals</p></div><nav className="ml-auto flex gap-2"><Link to="/songs" className="rounded-lg border border-[#2B3D50] px-3 py-2 text-xs text-[#AFC0CF]">Songs & Hymns</Link><Link to="/voice" className="rounded-lg border border-[#2B3D50] px-3 py-2 text-xs text-[#AFC0CF]">Voice dashboard</Link></nav></div></header><main className="mx-auto max-w-[1600px] space-y-5 p-5 lg:p-8"><div><p className="text-xs uppercase tracking-[0.24em] text-[#83D3E7]">Worship library</p><h1 className="mt-1 font-serif text-3xl text-white">Hymnals</h1><p className="mt-1 max-w-2xl text-sm text-[#8EA2B5]">Manage collection numbering and browse global public-domain hymnals without copying songs into every workspace.</p></div>{error && <div className="rounded-lg border border-red-900 bg-red-950/40 px-4 py-3 text-sm text-red-200">{error}</div>}<div className="grid gap-5 xl:grid-cols-[360px_1fr]"><section className="space-y-4"><form onSubmit={saveHymnal} className="rounded-2xl border border-[#24384C] bg-[#0D1A27] p-4"><div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-semibold text-white">{editing ? 'Edit hymnal' : 'Create hymnal'}</h2>{editing && <button type="button" onClick={() => { setEditing(false); setForm({ name: '', description: '', language_code: 'en' }); }} className="text-xs text-[#83D3E7]">Cancel</button>}</div><input className={`${INPUT} mb-2`} value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} placeholder="Hymnal name" /><textarea className={`${INPUT} mb-2 min-h-20 resize-y`} value={form.description} onChange={event => setForm({ ...form, description: event.target.value })} placeholder="Description (optional)" /><input className={`${INPUT} mb-3`} value={form.language_code} onChange={event => setForm({ ...form, language_code: event.target.value })} placeholder="Language e.g. en" /><button disabled={busy || !form.name.trim()} className="rounded-lg px-4 py-2 text-sm font-semibold text-[#07131D] disabled:opacity-40" style={{ background: PRIMARY }}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Create hymnal'}</button></form><div className="space-y-2">{hymnals.map(hymnal => <button type="button" key={hymnal.id} onClick={() => setSelectedId(hymnal.id)} className={`w-full rounded-xl border p-4 text-left ${selectedId === hymnal.id ? 'border-[#83D3E7] bg-[#17394A]' : 'border-[#24384C] bg-[#101F2D]'}`}><div className="flex items-start justify-between gap-2"><span className="font-medium text-white">{hymnal.name}</span>{hymnal.is_global && <span className="rounded-full border border-[#2B6273] px-2 py-0.5 text-[10px] text-[#83D3E7]">Global</span>}</div><p className="mt-1 text-xs text-[#8EA2B5]">{hymnal.song_count || 0} hymns · {hymnal.language_code || 'en'}</p></button>)}{!hymnals.length && <p className="rounded-xl border border-[#24384C] p-5 text-sm text-[#71879A]">No hymnals are available yet.</p>}</div></section><section className="rounded-2xl border border-[#24384C] bg-[#0D1A27] p-5">{detail ? <><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs uppercase tracking-[0.2em] text-[#83D3E7]">{detail.is_global ? 'Global hymnal' : 'Workspace hymnal'}</p><h2 className="mt-1 font-serif text-2xl text-white">{detail.name}</h2><p className="mt-1 text-sm text-[#8EA2B5]">{detail.description || 'No description'} · {detail.songs?.length || 0} hymns</p></div>{!detail.is_global && <div className="flex gap-2"><button type="button" onClick={() => { setEditing(true); setForm({ name: detail.name, description: detail.description || '', language_code: detail.language_code || 'en' }); }} className="rounded-lg border border-[#2B3D50] px-3 py-2 text-xs text-[#AFC0CF]">Edit</button><button type="button" onClick={() => removeHymnal(detail)} className="rounded-lg border border-red-900 px-3 py-2 text-xs text-red-300">Archive</button></div>}</div><div className="mt-6 grid gap-5 lg:grid-cols-2"><div><h3 className="mb-2 text-sm font-semibold text-white">Numbered hymns</h3><div className="space-y-2">{(detail.songs || []).map(song => <div key={song.id} className="flex items-center justify-between gap-3 rounded-lg border border-[#24384C] bg-[#101F2D] px-3 py-3"><span className="min-w-0 truncate text-sm text-white"><span className="mr-3 text-[#83D3E7]">{song.collection_hymn_number || '—'}</span>{song.title}</span>{!detail.is_global && <button type="button" onClick={() => removeMember(song)} className="text-xs text-red-300">Remove</button>}</div>)}{!detail.songs?.length && <p className="text-sm text-[#71879A]">This hymnal has no members yet.</p>}</div></div>{!detail.is_global && <div><h3 className="mb-2 text-sm font-semibold text-white">Add a hymn</h3><input className={`${INPUT} mb-2`} value={search} onChange={event => setSearch(event.target.value)} placeholder="Search hymn title or author" /><div className="max-h-80 space-y-2 overflow-y-auto">{songs.filter(song => !memberIds.has(song.id)).map(song => <div key={song.id} className="rounded-lg border border-[#24384C] bg-[#101F2D] p-3"><p className="text-sm text-white">{song.title}</p><p className="mt-1 text-xs text-[#71879A]">{song.artist || 'Unknown author'}</p><button type="button" onClick={() => { const number = window.prompt(`Collection number for “${song.title}”`); if (number) addMember(song, number); }} className="mt-2 rounded border border-[#2B6273] px-2 py-1 text-xs text-[#83D3E7]">Add and number</button></div>)}{!songs.length && <p className="text-sm text-[#71879A]">No hymn records match your search.</p>}</div></div>}</div></> : <div className="flex min-h-80 items-center justify-center text-center text-sm text-[#71879A]">Choose a hymnal to manage its numbered songs.</div>}</section></div></main></div>;
}
