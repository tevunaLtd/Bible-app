import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import ShemaBrand from '../components/ShemaBrand';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';

const C = {
  page: 'min-h-screen bg-[#08131F] text-[#E7EEF5]',
  card: 'rounded-2xl border border-[#24384C] bg-[#0D1A27]',
  input: 'w-full rounded-lg border border-[#2B4358] bg-[#132739] px-3 py-2.5 text-sm text-white outline-none placeholder:text-[#7890A4] focus:border-[#83D3E7]',
  button: 'rounded-lg border border-[#2B4358] px-3 py-2 text-sm text-[#C7D6E2] hover:border-[#83D3E7] disabled:opacity-40',
  primary: 'rounded-lg bg-[#83D3E7] px-4 py-2.5 text-sm font-semibold text-[#07131D] hover:bg-[#A6E5F1] disabled:opacity-40',
  muted: 'text-[#8EA2B5]',
};

const EMPTY_FORM = {
  name: '', description: '', background_color: '#0D1B2A', text_color: '#F5EAD6',
  accent_color: '#83D3E7', font_family: 'system-ui', font_size: '3',
  text_alignment: 'center', reference_position: 'top', background_url: '',
  overlay_color: '#00000044', safe_margin: '8vw',
};

function formFrom(theme) {
  return Object.fromEntries(Object.keys(EMPTY_FORM).map(key => [key, theme?.[key] ?? EMPTY_FORM[key]]));
}

function ThemePreview({ theme }) {
  return <div className="flex min-h-40 flex-col justify-center rounded-xl p-5 text-center" style={{ backgroundColor: theme.background_color, color: theme.text_color, fontFamily: theme.font_family }}>
    <p className="text-[10px] uppercase tracking-[.28em]" style={{ color: theme.accent_color }}>{theme.reference_position === 'hidden' ? 'Shema Voice' : 'John 3:16'}</p>
    <p className="mt-3 text-xl font-semibold">For God so loved the world</p>
    <p className="mt-2 text-xs opacity-75">Presentation preview</p>
  </div>;
}

export default function ThemesPage() {
  const { isLocalMode, activeWorkspace } = useAuth();
  const [themes, setThemes] = useState([]);
  const [selected, setSelected] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formOpen, setFormOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function load() {
    setLoading(true); setError('');
    if (isLocalMode) { setThemes([]); setLoading(false); return; }
    const result = await supabase.voiceThemes.list();
    if (result.error) setError(result.error.message);
    else {
      const next = result.data || [];
      setThemes(next);
      if (selected) setSelected(next.find(item => item.id === selected.id) || null);
    }
    setLoading(false);
  }

  useEffect(() => { load(); }, [isLocalMode]);

  function createTheme() { setSelected(null); setForm(EMPTY_FORM); setFormOpen(true); }
  function editTheme(theme) { if (theme.is_global) return; setSelected(theme); setForm(formFrom(theme)); setFormOpen(true); }

  async function save(event) {
    event.preventDefault(); setBusy(true); setError('');
    const result = selected
      ? await supabase.voiceThemes.update(selected.id, form)
      : await supabase.voiceThemes.create(form);
    if (result.error) setError(result.error.message);
    else { setFormOpen(false); setSelected(result.data); await load(); }
    setBusy(false);
  }

  async function duplicate(theme) {
    const name = window.prompt('Name for the copied theme', `${theme.name} copy`);
    if (!name?.trim()) return;
    const result = await supabase.voiceThemes.duplicate(theme.id, { name: name.trim() });
    if (result.error) setError(result.error.message); else { setSelected(result.data); await load(); }
  }

  async function setDefault(theme) {
    const result = await supabase.voiceThemes.setDefault(theme.id);
    if (result.error) setError(result.error.message); else await load();
  }

  async function archive(theme) {
    if (!window.confirm(`Archive “${theme.name}”? Existing presentations keep their saved appearance.`)) return;
    const result = await supabase.voiceThemes.archive(theme.id);
    if (result.error) setError(result.error.message); else { setSelected(null); await load(); }
  }

  return <div className={C.page}>
    <header className="sticky top-0 z-20 border-b border-[#213448] bg-[#0D1925]/95 px-5 py-3 backdrop-blur lg:px-8">
      <div className="mx-auto flex max-w-[1600px] items-center gap-4"><ShemaBrand size="sm" /><span className="hidden text-[#42586D] sm:inline">/</span><div className="hidden sm:block"><p className="text-[10px] uppercase tracking-[.22em] text-[#83D3E7]">Shema Voice</p><p className="text-xs text-[#8EA2B5]">Presentation themes</p></div><nav className="ml-auto flex gap-2"><Link to="/voice" className={C.button}>Voice dashboard</Link><Link to="/operator" className={C.button}>Present</Link><button className={C.primary} onClick={createTheme}>+ New theme</button></nav></div>
    </header>
    <main className="mx-auto max-w-[1600px] space-y-6 p-5 lg:p-8">
      <div><p className="text-xs uppercase tracking-[.24em] text-[#83D3E7]">Voice presentation</p><h1 className="mt-1 font-serif text-3xl text-white">Themes</h1><p className={`mt-1 max-w-3xl text-sm ${C.muted}`}>Choose a consistent look for Scripture, songs, hymns, media and live presentation. Built-in themes are available to every Voice workspace.</p><p className={`mt-2 text-xs ${C.muted}`}>Workspace: {activeWorkspace?.name || 'Not selected'}</p></div>
      {error && <div className="rounded-lg border border-red-900 bg-red-950/40 px-4 py-3 text-sm text-red-200">{error}</div>}
      {isLocalMode && <div className="rounded-lg border border-amber-700/60 bg-amber-950/30 px-4 py-3 text-sm text-amber-100">Connect a Voice workspace to save themes. Local presentation remains available without a database.</div>}
      {loading ? <div className={`${C.card} p-12 text-center text-sm ${C.muted}`}>Loading presentation themes…</div> : !themes.length ? <div className={`${C.card} border-dashed p-12 text-center`}><p className="text-lg text-white">No themes available</p><p className={`mt-2 text-sm ${C.muted}`}>Run the SV-004 database update, then reload this page.</p></div> : <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{themes.map(theme => <article key={theme.id} className={`${C.card} overflow-hidden ${selected?.id === theme.id ? 'border-[#83D3E7]' : ''}`}><ThemePreview theme={theme} /><div className="space-y-3 p-5"><div className="flex items-start justify-between gap-3"><div><h2 className="text-lg font-semibold text-white">{theme.name}</h2><p className={`mt-1 text-sm ${C.muted}`}>{theme.description || 'No description added'}</p></div>{theme.is_global ? <span className="rounded-full border border-[#2B6273] px-2 py-1 text-[10px] uppercase tracking-wider text-[#83D3E7]">Built-in</span> : <span className="rounded-full border border-[#40536A] px-2 py-1 text-[10px] uppercase tracking-wider text-[#AFC0CF]">Custom</span>}</div><div className="flex flex-wrap gap-2 text-xs text-[#AFC0CF]"><span className="rounded border border-[#2B4358] px-2 py-1">{theme.font_family}</span><span className="rounded border border-[#2B4358] px-2 py-1 capitalize">{theme.text_alignment}</span>{theme.is_default && <span className="rounded border border-[#2B6273] px-2 py-1 text-[#83D3E7]">Workspace default</span>}</div><div className="flex flex-wrap gap-2"><button className={C.button} onClick={() => setDefault(theme)} disabled={theme.is_global || theme.is_default}>Use as default</button>{theme.is_global ? <button className={C.primary} onClick={() => duplicate(theme)}>Duplicate</button> : <><button className={C.button} onClick={() => editTheme(theme)}>Edit</button><button className={C.button} onClick={() => duplicate(theme)}>Duplicate</button><button className="rounded-lg border border-red-900/60 px-3 py-2 text-sm text-red-300" onClick={() => archive(theme)}>Archive</button></>}</div></div></article>)}</div>}
    </main>
    {formOpen && <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-4"><form onSubmit={save} className={`${C.card} w-full max-w-2xl p-6`}><div className="flex items-center justify-between gap-4"><div><p className="text-xs uppercase tracking-widest text-[#83D3E7]">Custom theme</p><h2 className="mt-1 text-2xl text-white">{selected ? 'Edit theme' : 'Create theme'}</h2></div><button type="button" className={C.button} onClick={() => setFormOpen(false)}>Close</button></div><div className="mt-5 grid gap-4 sm:grid-cols-2"><label className="text-sm text-[#C7D6E2] sm:col-span-2">Theme name<input required className={`${C.input} mt-2`} value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} placeholder="Sunday worship" /></label><label className="text-sm text-[#C7D6E2] sm:col-span-2">Description<textarea className={`${C.input} mt-2`} rows="2" value={form.description} onChange={event => setForm({ ...form, description: event.target.value })} placeholder="A clear, readable theme for worship services" /></label>{[['background_color','Background'],['text_color','Text'],['accent_color','Accent'],['overlay_color','Overlay']].map(([key, label]) => <label key={key} className="text-sm text-[#C7D6E2]">{label}<span className="mt-2 flex gap-2"><input type="color" className="h-10 w-12 rounded border border-[#2B4358] bg-transparent" value={/^#[0-9a-f]{6}$/i.test(form[key]) ? form[key] : '#000000'} onChange={event => setForm({ ...form, [key]: event.target.value })} /><input className={C.input} value={form[key]} onChange={event => setForm({ ...form, [key]: event.target.value })} /></span></label>)}<label className="text-sm text-[#C7D6E2]">Font family<select className={`${C.input} mt-2`} value={form.font_family} onChange={event => setForm({ ...form, font_family: event.target.value })}><option>system-ui</option><option>Arial</option><option>Georgia, serif</option><option>Palatino Linotype, serif</option></select></label><label className="text-sm text-[#C7D6E2]">Text size<select className={`${C.input} mt-2`} value={form.font_size} onChange={event => setForm({ ...form, font_size: event.target.value })}>{['1','2','3','4','5','6'].map(value => <option key={value} value={value}>{value}</option>)}</select></label><label className="text-sm text-[#C7D6E2]">Text alignment<select className={`${C.input} mt-2`} value={form.text_alignment} onChange={event => setForm({ ...form, text_alignment: event.target.value })}><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></label><label className="text-sm text-[#C7D6E2]">Reference position<select className={`${C.input} mt-2`} value={form.reference_position} onChange={event => setForm({ ...form, reference_position: event.target.value })}><option value="top">Top</option><option value="bottom">Bottom</option><option value="hidden">Hidden</option></select></label><label className="text-sm text-[#C7D6E2] sm:col-span-2">Background image URL (optional)<input className={`${C.input} mt-2`} value={form.background_url} onChange={event => setForm({ ...form, background_url: event.target.value })} placeholder="https://…" /></label></div><div className="mt-6 flex justify-end gap-2 border-t border-[#24384C] pt-4"><button type="button" className={C.button} onClick={() => setFormOpen(false)}>Cancel</button><button className={C.primary} disabled={busy || isLocalMode}>{busy ? 'Saving…' : selected ? 'Save changes' : 'Create theme'}</button></div></form></div>}
  </div>;
}
