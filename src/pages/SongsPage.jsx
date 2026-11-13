import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { getSongs, saveSong, deleteSong } from '../lib/songsDb';
import ShemaBrand from '../components/ShemaBrand';

const INP = 'w-full bg-[#0d1b2a] border border-[#243444] rounded-lg px-3 py-2 text-[#f5ead6] font-sans text-sm placeholder-[#3a4a5a] focus:outline-none focus:border-[#d4af37]';

function blankSong() {
  return {
    id: crypto.randomUUID(),
    title: '',
    artist: '',
    sections: [{ id: crypto.randomUUID(), label: 'Verse 1', lyrics: '' }],
  };
}

function SongForm({ song, onSave, onCancel }) {
  const [form, setForm] = useState(song);

  function set(k, v) { setForm(f => ({ ...f, [k]: v })); }

  function updateSection(id, key, val) {
    setForm(f => ({ ...f, sections: f.sections.map(s => s.id === id ? { ...s, [key]: val } : s) }));
  }

  function addSection() {
    const label = `Verse ${form.sections.filter(s => s.label.startsWith('Verse')).length + 1}`;
    setForm(f => ({ ...f, sections: [...f.sections, { id: crypto.randomUUID(), label, lyrics: '' }] }));
  }

  function addChorus() {
    setForm(f => ({ ...f, sections: [...f.sections, { id: crypto.randomUUID(), label: 'Chorus', lyrics: '' }] }));
  }

  function addBridge() {
    setForm(f => ({ ...f, sections: [...f.sections, { id: crypto.randomUUID(), label: 'Bridge', lyrics: '' }] }));
  }

  function removeSection(id) {
    if (form.sections.length <= 1) return;
    setForm(f => ({ ...f, sections: f.sections.filter(s => s.id !== id) }));
  }

  function moveSection(id, dir) {
    const arr = [...form.sections];
    const idx = arr.findIndex(s => s.id === id);
    const to  = idx + dir;
    if (to < 0 || to >= arr.length) return;
    [arr[idx], arr[to]] = [arr[to], arr[idx]];
    setForm(f => ({ ...f, sections: arr }));
  }

  return (
    <div className="bg-[#1a2a3a] border border-[#243444] rounded-2xl p-6 space-y-5">
      <h3 className="text-[#d4af37] font-sans font-semibold">{form.title || 'New song'}</h3>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-[#c8b89a] font-sans text-xs mb-1">Title *</label>
          <input value={form.title} onChange={e => set('title', e.target.value)}
            placeholder="Amazing Grace" className={INP} />
        </div>
        <div>
          <label className="block text-[#c8b89a] font-sans text-xs mb-1">Artist / Composer</label>
          <input value={form.artist} onChange={e => set('artist', e.target.value)}
            placeholder="John Newton" className={INP} />
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <label className="text-[#c8b89a] font-sans text-xs uppercase tracking-wider">Sections</label>
          <div className="flex gap-2">
            <button onClick={addSection}
              className="text-[#4a5a6a] hover:text-[#c8b89a] font-sans text-xs px-2 py-1 rounded border border-[#243444] transition-colors">
              + Verse
            </button>
            <button onClick={addChorus}
              className="text-[#4a5a6a] hover:text-[#c8b89a] font-sans text-xs px-2 py-1 rounded border border-[#243444] transition-colors">
              + Chorus
            </button>
            <button onClick={addBridge}
              className="text-[#4a5a6a] hover:text-[#c8b89a] font-sans text-xs px-2 py-1 rounded border border-[#243444] transition-colors">
              + Bridge
            </button>
          </div>
        </div>

        {form.sections.map((sec, idx) => (
          <div key={sec.id} className="bg-[#0d1b2a] border border-[#1e3050] rounded-xl p-4 space-y-2">
            <div className="flex items-center gap-2">
              <input
                value={sec.label}
                onChange={e => updateSection(sec.id, 'label', e.target.value)}
                className="bg-transparent border-b border-[#243444] focus:border-[#d4af37] text-[#d4af37] font-sans text-xs font-semibold focus:outline-none w-28 pb-0.5"
              />
              <div className="ml-auto flex gap-1">
                <button onClick={() => moveSection(sec.id, -1)} disabled={idx === 0}
                  className="text-[#3a4a5a] hover:text-[#8a8a8a] font-sans text-xs px-1.5 py-0.5 disabled:opacity-30">↑</button>
                <button onClick={() => moveSection(sec.id,  1)} disabled={idx === form.sections.length - 1}
                  className="text-[#3a4a5a] hover:text-[#8a8a8a] font-sans text-xs px-1.5 py-0.5 disabled:opacity-30">↓</button>
                <button onClick={() => removeSection(sec.id)} disabled={form.sections.length <= 1}
                  className="text-[#3a4a5a] hover:text-red-400 font-sans text-xs px-1.5 py-0.5 disabled:opacity-30">✕</button>
              </div>
            </div>
            <textarea
              value={sec.lyrics}
              onChange={e => updateSection(sec.id, 'lyrics', e.target.value)}
              placeholder="Type lyrics here — each line on a new line"
              rows={5}
              className="w-full bg-[#1a2a3a] border border-[#243444] rounded-lg px-3 py-2 font-serif text-sm text-[#f5ead6] placeholder-[#3a4a5a] focus:outline-none focus:border-[#d4af37] resize-y"
            />
          </div>
        ))}
      </div>

      <div className="flex gap-3 pt-1">
        <button
          onClick={() => form.title.trim() && onSave(form)}
          disabled={!form.title.trim()}
          className="bg-[#d4af37] hover:bg-[#c4a030] disabled:opacity-40 disabled:cursor-not-allowed text-[#0d1b2a] font-sans font-semibold px-5 py-2 rounded-lg text-sm transition-colors">
          Save song
        </button>
        <button onClick={onCancel}
          className="text-[#6a7a8a] hover:text-[#f5ead6] font-sans text-sm px-5 py-2 rounded-lg transition-colors">
          Cancel
        </button>
      </div>
    </div>
  );
}

export default function SongsPage() {
  const { church } = useAuth();
  const gold = church?.primary_color || '#d4af37';

  const [songs,    setSongs]    = useState([]);
  const [search,   setSearch]   = useState('');
  const [editing,  setEditing]  = useState(null);
  const [creating, setCreating] = useState(false);
  const [expanded, setExpanded] = useState(null);

  useEffect(() => { setSongs(getSongs()); }, []);

  function handleSave(song) {
    setSongs(saveSong(song));
    setEditing(null);
    setCreating(false);
  }

  function handleDelete(id) {
    if (!window.confirm('Delete this song from the library?')) return;
    setSongs(deleteSong(id));
    if (expanded === id) setExpanded(null);
  }

  const filtered = songs.filter(s =>
    !search.trim() ||
    s.title.toLowerCase().includes(search.toLowerCase()) ||
    (s.artist || '').toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-[#0a1520] text-[#f5ead6] flex flex-col">
      {/* Header */}
      <header className="border-b border-[#1e3050] px-6 py-3 flex items-center gap-4 bg-[#0d1b2a] shrink-0">
        <ShemaBrand size="sm" />
        <span className="text-[#1e3050]">|</span>
        <Link to="/operator" className="text-[#3a4a5a] hover:text-[#8a8a8a] font-sans text-sm transition-colors">← Operator</Link>
        <span className="text-[#1e3050]">|</span>
        <h1 className="font-serif text-xl" style={{ color: gold }}>Songs Library</h1>
        <div className="ml-auto flex items-center gap-3">
          <input
            value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search by title or artist…"
            className="bg-[#1a2a3a] border border-[#243444] rounded-lg px-3 py-1.5 font-sans text-sm text-[#f5ead6] placeholder-[#3a4a5a] focus:outline-none focus:border-[#d4af37] w-52"
          />
          <button
            onClick={() => { setCreating(true); setEditing(null); setExpanded(null); }}
            className="font-sans font-semibold px-4 py-1.5 rounded-lg text-sm text-[#0d1b2a] transition-colors"
            style={{ background: gold }}>
            + New song
          </button>
        </div>
      </header>

      <div className="flex-1 p-6 max-w-4xl mx-auto w-full space-y-3">
        {/* New song form */}
        {creating && (
          <SongForm song={blankSong()} onSave={handleSave} onCancel={() => setCreating(false)} />
        )}

        {/* Empty state */}
        {filtered.length === 0 && !creating && (
          <div className="text-center py-20">
            <p className="text-4xl mb-4 select-none" style={{ color: gold + '30' }}>🎵</p>
            <p className="text-[#3a4a5a] font-sans text-sm">
              {search ? 'No songs match your search.' : 'No songs in library yet.'}
            </p>
          </div>
        )}

        {/* Song cards */}
        {filtered.map(song => (
          <div key={song.id}>
            {editing?.id === song.id ? (
              <SongForm song={editing} onSave={handleSave} onCancel={() => setEditing(null)} />
            ) : (
              <div className="bg-[#1a2a3a] border border-[#243444] rounded-2xl overflow-hidden">
                {/* Summary row */}
                <div
                  className="flex items-center gap-4 px-5 py-4 cursor-pointer hover:bg-[#1e2e3e] transition-colors"
                  onClick={() => setExpanded(expanded === song.id ? null : song.id)}>
                  <div className="flex-1 min-w-0">
                    <p className="font-sans font-semibold text-[#f5ead6] truncate">{song.title}</p>
                    <p className="font-sans text-xs text-[#5a6a7a] mt-0.5">
                      {song.artist || <span className="italic">No artist</span>}
                      {' · '}
                      {song.sections.length} section{song.sections.length !== 1 ? 's' : ''}
                      {' · '}
                      <span className="text-[#3a4a5a]">{song.sections.map(s => s.label).join(', ')}</span>
                    </p>
                  </div>
                  <div className="flex gap-2 shrink-0" onClick={e => e.stopPropagation()}>
                    <button
                      onClick={() => { setEditing(song); setCreating(false); setExpanded(null); }}
                      className="text-[#4a5a6a] hover:text-[#c8b89a] font-sans text-xs px-3 py-1.5 rounded-lg border border-[#243444] hover:border-[#3a4a5a] transition-colors">
                      Edit
                    </button>
                    <button
                      onClick={() => handleDelete(song.id)}
                      className="text-[#4a5a6a] hover:text-red-400 font-sans text-xs px-3 py-1.5 rounded-lg border border-[#243444] hover:border-red-900 transition-colors">
                      Delete
                    </button>
                  </div>
                  <span className="text-[#3a4a5a] font-sans text-xs shrink-0">
                    {expanded === song.id ? '▲' : '▼'}
                  </span>
                </div>

                {/* Expanded lyrics preview */}
                {expanded === song.id && (
                  <div className="border-t border-[#1e3050] px-5 py-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {song.sections.map(sec => (
                      <div key={sec.id} className="bg-[#0d1b2a] rounded-xl p-3">
                        <p className="font-sans text-xs font-semibold mb-2" style={{ color: gold }}>{sec.label}</p>
                        <p className="font-serif text-sm text-[#c8b89a] leading-relaxed whitespace-pre-line">{sec.lyrics}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
