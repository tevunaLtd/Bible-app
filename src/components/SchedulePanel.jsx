import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { getSongs } from '../lib/songsDb';
import { getSchedule, saveSchedule } from '../lib/scheduleDb';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { CHAPTER_COUNTS } from '../lib/constants';

const ICONS = { song: '🎵', scripture: '📖', announcement: '📢', media: '▧' };

function parseRef(input) {
  const m = input.trim().match(
    /^((?:\d\s*)?[A-Za-z][A-Za-z\s]*?)\s+(\d+):(\d+)(?:\s*[-–—]\s*(\d+))?\s*$/
  );
  if (!m) return null;
  const raw  = m[1].trim().replace(/^(\d)\s*/, (_, n) => n + ' ');
  const book = raw.replace(/\b\w/g, c => c.toUpperCase());
  if (!CHAPTER_COUNTS[book]) return null;
  const chapter    = parseInt(m[2], 10);
  const verseStart = parseInt(m[3], 10);
  const verseEnd   = m[4] ? parseInt(m[4], 10) : verseStart;
  if (chapter < 1 || verseStart < 1) return null;
  return { book, chapter, verseStart, verseEnd };
}

function formatRef({ book, chapter, verseStart, verseEnd }) {
  return verseEnd && verseEnd !== verseStart
    ? `${book} ${chapter}:${verseStart}–${verseEnd}`
    : `${book} ${chapter}:${verseStart}`;
}

export default function SchedulePanel({ onLoadVerse, onBroadcast, colors }) {
  const { isLocalMode } = useAuth();
  const gold = colors?.primary || '#d4af37';

  const [items,       setItems]       = useState(() => getSchedule());
  const [activeId,    setActiveId]    = useState(null);
  const [draggedId,   setDraggedId]   = useState(null);
  const [liveSect,    setLiveSect]    = useState(null);  // { itemId, sectionId }
  const [songs,       setSongs]       = useState([]);
  const [showAdd,     setShowAdd]     = useState(false);
  const [addType,     setAddType]     = useState('song');
  const [songSearch,  setSongSearch]  = useState('');
  const [addRef,      setAddRef]      = useState('');
  const [addRefErr,   setAddRefErr]   = useState('');
  const [addTitle,    setAddTitle]    = useState('');
  const [addBody,     setAddBody]     = useState('');

  useEffect(() => {
    let mounted = true;
    if (isLocalMode) {
      setSongs(getSongs());
      return () => { mounted = false; };
    }
    supabase.voiceSongs.list({ page_size: 500 }).then(({ data, error }) => {
      if (!mounted) return;
      if (!error && Array.isArray(data?.data)) setSongs(data.data);
      else setSongs(getSongs());
    });
    return () => { mounted = false; };
  }, [isLocalMode]);

  function persist(next) {
    setItems(next);
    saveSchedule(next);
  }

  function moveItem(id, dir) {
    const arr = [...items];
    const idx = arr.findIndex(i => i.id === id);
    const to  = idx + dir;
    if (to < 0 || to >= arr.length) return;
    [arr[idx], arr[to]] = [arr[to], arr[idx]];
    persist(arr);
  }

  function removeItem(id) {
    persist(items.filter(i => i.id !== id));
    if (activeId === id) setActiveId(null);
  }

  function dropItem(targetId) {
    if (!draggedId || draggedId === targetId) return;
    const arr = [...items];
    const from = arr.findIndex(item => item.id === draggedId);
    const to = arr.findIndex(item => item.id === targetId);
    if (from < 0 || to < 0) return;
    const [moved] = arr.splice(from, 1);
    arr.splice(to, 0, moved);
    persist(arr);
    setDraggedId(null);
  }

  function addItem(item) {
    const next = [...items, { ...item, id: crypto.randomUUID() }];
    persist(next);
    setShowAdd(false);
    resetAdd();
  }

  function resetAdd() {
    setSongSearch(''); setAddRef(''); setAddRefErr(''); setAddTitle(''); setAddBody('');
  }

  function handleClickItem(item) {
    setActiveId(item.id);
    if (item.type === 'scripture' && item.ref) onLoadVerse(item.ref);
  }

  function displayMedia(item) {
    onBroadcast({ type: 'media', title: item.mediaTitle, mediaType: item.mediaType, storageUrl: item.storageUrl, sourceUrl: item.sourceUrl, presentationConfig: item.presentationConfig || {} });
  }

  function displaySection(item, section) {
    setLiveSect({ itemId: item.id, sectionId: section.id });
    onBroadcast({ type: 'song', title: item.songTitle, artist: item.songArtist, sectionLabel: section.label, lyrics: section.lyrics });
  }

  function handleAddSong(song) {
    addItem({ type: 'song', songId: song.id, songTitle: song.title, songArtist: song.artist, sections: song.sections });
  }

  function handleAddScripture() {
    const ref = parseRef(addRef);
    if (!ref) { setAddRefErr('Try "John 3:16" or "Romans 8:1-4"'); return; }
    addItem({ type: 'scripture', ref, reference: formatRef(ref) });
  }

  function handleAddAnnouncement() {
    if (!addTitle.trim()) return;
    addItem({ type: 'announcement', title: addTitle.trim(), body: addBody.trim() });
  }

  const activeItem = items.find(i => i.id === activeId);
  const filteredSongs = songs.filter(s =>
    !songSearch.trim() ||
    s.title.toLowerCase().includes(songSearch.toLowerCase()) ||
    (s.artist || '').toLowerCase().includes(songSearch.toLowerCase())
  );

  const INP = 'w-full bg-[#1a2a3a] border border-[#243444] rounded-lg px-3 py-2 font-sans text-sm text-[#f5ead6] placeholder-[#3a4a5a] focus:outline-none focus:border-[#d4af37]';

  return (
    <div className="flex flex-col h-full gap-4 overflow-hidden">

      {/* ── Header + list ──────────────────────────────────── */}
      <div className="shrink-0 space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-[#5a6a7a] font-sans text-xs uppercase tracking-wider">Service Schedule</h3>
          <div className="flex items-center gap-3">
            <Link to="/songs" className="text-[#4a5a6a] hover:text-[#8a8a8a] font-sans text-xs transition-colors">
              Manage songs
            </Link>
            <button
              onClick={() => { setShowAdd(p => !p); resetAdd(); }}
              className="font-sans text-xs font-medium px-2.5 py-1 rounded-lg border transition-colors"
              style={{ color: gold, borderColor: gold + '55', background: gold + '18' }}>
              {showAdd ? '✕ Cancel' : '+ Add item'}
            </button>
          </div>
        </div>

        {items.length === 0 && !showAdd && (
          <p className="text-[#3a4a5a] font-sans text-xs italic text-center py-6">
            No items yet — add songs, scriptures, and announcements to plan your service.
          </p>
        )}

        <div className="space-y-1 max-h-52 overflow-y-auto">
          {items.map((item, idx) => {
            const isActive = item.id === activeId;
            const isLive   = liveSect?.itemId === item.id;
            return (
              <div
                key={item.id}
                draggable
                onDragStart={() => setDraggedId(item.id)}
                onDragOver={event => event.preventDefault()}
                onDrop={() => dropItem(item.id)}
                onDragEnd={() => setDraggedId(null)}
                onClick={() => handleClickItem(item)}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg cursor-grab border transition-colors ${draggedId === item.id ? 'opacity-50' : ''}`}
                style={{
                  background:  isActive ? gold + '18' : '#0d1b2a',
                  borderColor: isActive ? gold + '55' : '#1e3050',
                  color:       isActive ? '#f5ead6'  : '#7a8a9a',
                }}>
                <span className="text-sm shrink-0">{ICONS[item.type]}</span>
                <span className="font-sans text-xs truncate flex-1">
                  {item.type === 'song'        ? item.songTitle
                   : item.type === 'scripture' ? item.reference
                   : item.type === 'media' ? item.mediaTitle
                   : item.title}
                </span>
                {isLive && <span className="w-1.5 h-1.5 rounded-full bg-red-400 animate-pulse shrink-0" />}
                <div className="flex gap-0.5 shrink-0" onClick={e => e.stopPropagation()}>
                  <button onClick={() => moveItem(item.id, -1)} disabled={idx === 0}
                    className="px-1.5 py-0.5 rounded font-sans text-xs text-[#3a4a5a] hover:text-[#8a8a8a] disabled:opacity-30">↑</button>
                  <button onClick={() => moveItem(item.id,  1)} disabled={idx === items.length - 1}
                    className="px-1.5 py-0.5 rounded font-sans text-xs text-[#3a4a5a] hover:text-[#8a8a8a] disabled:opacity-30">↓</button>
                  <button onClick={() => removeItem(item.id)}
                    className="px-1.5 py-0.5 rounded font-sans text-xs text-[#3a4a5a] hover:text-red-400">✕</button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ── Add form ───────────────────────────────────────── */}
      {showAdd && (
        <div className="bg-[#0d1b2a] border border-[#1e3050] rounded-xl p-4 space-y-3 shrink-0">
          {/* Type toggle */}
          <div className="flex gap-1 bg-[#1a2a3a] rounded-lg p-0.5">
            {['song', 'scripture', 'announcement'].map(t => (
              <button key={t} onClick={() => setAddType(t)}
                className="flex-1 py-1 rounded-md font-sans text-xs font-medium transition-colors capitalize"
                style={addType === t ? { background: gold, color: '#0d1b2a' } : { color: '#6a7a8a' }}>
                {t === 'scripture' ? 'Scripture' : t === 'announcement' ? 'Slide' : 'Song'}
              </button>
            ))}
          </div>

          {addType === 'song' && (
            <div className="space-y-2">
              <input value={songSearch} onChange={e => setSongSearch(e.target.value)}
                placeholder="Search songs…" className={INP} />
              <div className="max-h-40 overflow-y-auto space-y-1 pr-1">
                {filteredSongs.length === 0 ? (
                  <p className="text-[#3a4a5a] font-sans text-xs text-center py-3 italic">
                    No songs found — <Link to="/songs" className="text-[#d4af37] hover:underline">add songs to library</Link>
                  </p>
                ) : filteredSongs.map(s => (
                  <button key={s.id} onClick={() => handleAddSong(s)}
                    className="w-full text-left px-3 py-2 rounded-lg bg-[#1a2a3a] hover:bg-[#243444] transition-colors flex items-center gap-2">
                    <span className="text-[#c8b89a] font-sans text-xs font-medium truncate">{s.title}</span>
                    {s.artist && <span className="text-[#4a5a6a] font-sans text-xs shrink-0">{s.artist}</span>}
                  </button>
                ))}
              </div>
            </div>
          )}

          {addType === 'scripture' && (
            <div className="space-y-2">
              <input value={addRef} onChange={e => { setAddRef(e.target.value); setAddRefErr(''); }}
                onKeyDown={e => e.key === 'Enter' && handleAddScripture()}
                placeholder="e.g. John 3:16 or Romans 8:1-4" className={INP} />
              {addRefErr && <p className="text-red-400 font-sans text-xs">{addRefErr}</p>}
              <button onClick={handleAddScripture}
                className="px-4 py-1.5 rounded-lg font-sans text-xs font-semibold text-[#0d1b2a]"
                style={{ background: gold }}>
                Add to schedule
              </button>
            </div>
          )}

          {addType === 'announcement' && (
            <div className="space-y-2">
              <input value={addTitle} onChange={e => setAddTitle(e.target.value)}
                placeholder="Title — e.g. Welcome" className={INP} />
              <textarea value={addBody} onChange={e => setAddBody(e.target.value)}
                placeholder="Body text (optional)" rows={3}
                className={INP + ' resize-none'} />
              <button onClick={handleAddAnnouncement} disabled={!addTitle.trim()}
                className="px-4 py-1.5 rounded-lg font-sans text-xs font-semibold text-[#0d1b2a] disabled:opacity-40"
                style={{ background: gold }}>
                Add to schedule
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── Active item controls ───────────────────────────── */}
      {activeItem && (
        <div className="flex-1 overflow-y-auto min-h-0">
          <div className="border-t border-[#1e3050] pt-4 space-y-3">

            {/* Song — section buttons */}
            {activeItem.type === 'song' && (
              <>
                <div className="flex items-baseline gap-2">
                  <p className="font-sans text-sm font-semibold" style={{ color: gold }}>{activeItem.songTitle}</p>
                  {activeItem.songArtist && (
                    <p className="text-[#4a5a6a] font-sans text-xs">{activeItem.songArtist}</p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {(activeItem.sections || []).map(section => {
                    const isLive = liveSect?.itemId === activeItem.id && liveSect?.sectionId === section.id;
                    return (
                      <button
                        key={section.id}
                        onClick={() => displaySection(activeItem, section)}
                        className="px-3 py-2 rounded-lg font-sans text-xs font-medium border transition-all"
                        style={isLive
                          ? { background: gold, color: '#0d1b2a', borderColor: gold }
                          : { background: '#1a2a3a', color: '#c8b89a', borderColor: '#243444' }}>
                        {isLive && '▶ '}{section.label}
                      </button>
                    );
                  })}
                </div>
                {liveSect?.itemId === activeItem.id && (() => {
                  const sec = activeItem.sections.find(s => s.id === liveSect.sectionId);
                  return sec ? (
                    <div className="bg-[#0d1b2a] border border-[#1e3050] rounded-xl p-3">
                      <p className="text-[#4a5a6a] font-sans text-xs mb-2">{sec.label}</p>
                      <p className="text-[#c8b89a] font-serif text-sm leading-relaxed whitespace-pre-line">{sec.lyrics}</p>
                    </div>
                  ) : null;
                })()}
              </>
            )}

            {/* Scripture */}
            {activeItem.type === 'scripture' && (
              <div className="space-y-2">
                <p className="font-sans text-sm font-semibold" style={{ color: gold }}>{activeItem.reference}</p>
                <p className="text-[#5a6a7a] font-sans text-xs">Verse loaded when selected above.</p>
                <button onClick={() => onLoadVerse(activeItem.ref)}
                  className="px-4 py-1.5 rounded-lg font-sans text-xs font-semibold text-[#0d1b2a]"
                  style={{ background: gold }}>
                  Display again
                </button>
              </div>
            )}

            {/* Announcement */}
            {activeItem.type === 'announcement' && (
              <div className="space-y-3">
                <p className="font-sans text-sm font-semibold" style={{ color: gold }}>{activeItem.title}</p>
                {activeItem.body && (
                  <p className="text-[#c8b89a] font-serif text-sm leading-relaxed whitespace-pre-line">{activeItem.body}</p>
                )}
                <button
                  onClick={() => onBroadcast({ type: 'announcement', title: activeItem.title, body: activeItem.body })}
                  className="px-4 py-1.5 rounded-lg font-sans text-xs font-semibold text-[#0d1b2a]"
                  style={{ background: gold }}>
                  Display on screen
                </button>
              </div>
            )}

            {activeItem.type === 'media' && (
              <div className="space-y-3">
                <p className="font-sans text-sm font-semibold" style={{ color: gold }}>{activeItem.mediaTitle}</p>
                <p className="text-[#5a6a7a] font-sans text-xs capitalize">{activeItem.mediaType || 'media'} · preview and live output are separate</p>
                <button onClick={() => displayMedia(activeItem)} className="px-4 py-1.5 rounded-lg font-sans text-xs font-semibold text-[#0d1b2a]" style={{ background: gold }}>Send to live</button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
