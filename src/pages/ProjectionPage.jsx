/**
 * ProjectionPage — full-screen display for a second monitor / projector.
 *
 * URL: /projection/:id?fontSize=3
 *   id       — church ID (passed by OperatorPage)
 *   fontSize — 1-5 scale (optional, default 3)
 *
 * Content types (via BroadcastChannel or Supabase realtime):
 *   verse        — Bible passage (existing)
 *   song         — worship song section (lyrics)
 *   announcement — custom title + body slide
 */

import { useState, useEffect } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';

const FONT_CLAMP = [
  'clamp(1.1rem, 2.5vw, 2.8rem)',
  'clamp(1.4rem, 3vw,  3.5rem)',
  'clamp(1.8rem, 4.5vw, 5rem)',
  'clamp(2.2rem, 5.5vw, 6rem)',
  'clamp(2.6rem, 7vw,   7.5rem)',
];
const REF_CLAMP = [
  'clamp(0.7rem, 1.2vw, 1.4rem)',
  'clamp(0.8rem, 1.5vw, 1.7rem)',
  'clamp(1rem,   2.2vw, 2.2rem)',
  'clamp(1.2rem, 2.8vw, 2.8rem)',
  'clamp(1.4rem, 3.5vw, 3.4rem)',
];

export default function ProjectionPage() {
  const { id: churchId } = useParams();
  const [params]         = useSearchParams();
  const branchId         = params.get('branch');
  const fsSetting = Math.min(5, Math.max(1, parseInt(params.get('fontSize') || '3', 10)));

  const [church,  setChurch]  = useState(null);
  const [content, setContent] = useState(null); // { type, ...fields }
  const [visible, setVisible] = useState(false);

  // BroadcastChannel — instant updates from operator tab (works in local mode)
  useEffect(() => {
    const bc = new BroadcastChannel('bible-live');
    bc.onmessage = ({ data }) => {
      if (data.type === 'clear') {
        setVisible(false);
        setTimeout(() => setContent(null), 500);
      } else if (data.type === 'verse') {
        show({ type: 'verse', ...data.verse });
      } else if (data.type === 'song') {
        show({ type: 'song', title: data.title, artist: data.artist, sectionLabel: data.sectionLabel, lyrics: data.lyrics });
      } else if (data.type === 'announcement') {
        show({ type: 'announcement', title: data.title, body: data.body });
      }
    };
    return () => bc.close();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Supabase realtime — for cloud mode (remote projection screens)
  useEffect(() => {
    let channel = null;
    let pollTimer = null;
    let lastUpdatedAt = null;

    async function init() {
      const { data: ch } = await supabase
        .from('churches').select('*').eq('id', churchId).maybeSingle();
      setChurch(ch);

      async function refreshLiveSession() {
        let liveQuery = supabase
          .from('live_sessions').select('*').eq('church_id', churchId);
        if (branchId) liveQuery = liveQuery.eq('branch_id', branchId);
        const { data: ls } = await liveQuery.maybeSingle();
        if (!ls || ls.updated_at === lastUpdatedAt) return;
        lastUpdatedAt = ls.updated_at;
        if (ls.is_cleared || !ls.verse_reference) {
          setVisible(false);
          setTimeout(() => setContent(null), 500);
        } else {
          show({ type: 'verse', text: ls.verse_text, reference: ls.verse_reference, translationName: ls.translation_name, verses: ls.verses ?? [] });
        }
      }
      await refreshLiveSession();
      pollTimer = setInterval(refreshLiveSession, 2000);

      /* Legacy realtime subscription is intentionally replaced by polling. */
      /* channel = supabase
        .channel(`projection-${churchId}`)
        .on('postgres_changes', {
          event: 'UPDATE', schema: 'public', table: 'live_sessions',
          filter: `church_id=eq.${churchId}`,
        }, payload => {
          const row = payload.new;
          if (row.is_cleared) {
            setVisible(false);
            setTimeout(() => setContent(null), 500);
          } else if (row.verse_reference) {
            show({ type: 'verse', text: row.verse_text, reference: row.verse_reference, translationName: row.translation_name, verses: row.verses ?? [] });
          }
        })
        .subscribe(); */
    }

    init();
    return () => {
      if (pollTimer) clearInterval(pollTimer);
      if (channel) supabase.removeChannel(channel);
    };
  }, [churchId, branchId]);

  function show(c) {
    setVisible(false);
    setTimeout(() => { setContent(c); setVisible(true); }, 400);
  }

  const gold    = church?.primary_color || '#d4af37';
  const bg      = church?.bg_color      || '#0d1b2a';
  const textCol = church?.text_color    || '#f5ead6';

  const fontClamp = FONT_CLAMP[fsSetting - 1];
  const refClamp  = REF_CLAMP[fsSetting - 1];

  const transition = {
    opacity:    visible ? 1 : 0,
    transform:  visible ? 'translateY(0) scale(1)' : 'translateY(18px) scale(0.98)',
    transition: 'opacity 0.5s ease, transform 0.5s ease',
  };

  return (
    <div
      className="min-h-screen flex items-center justify-center overflow-hidden select-none"
      style={{ background: bg, color: textCol }}
    >
      <div className="text-center px-16 max-w-[88vw] w-full" style={transition}>

        {/* ── Verse ──────────────────────────────────────────── */}
        {content?.type === 'verse' && (() => {
          const isMulti = content.verses?.length > 1;
          return (
            <>
              <p className="font-sans font-semibold tracking-widest mb-3"
                 style={{ fontSize: refClamp, color: gold }}>
                {content.reference}
              </p>
              <p className="font-sans uppercase tracking-widest mb-10"
                 style={{ fontSize: 'clamp(0.55rem, 0.9vw, 0.9rem)', color: '#3a4a5a' }}>
                {content.translationName}
              </p>
              {isMulti ? (
                <div className="space-y-5 font-serif leading-relaxed" style={{ fontSize: fontClamp }}>
                  {content.verses.map(v => (
                    <p key={v.verseNumber}>
                      <sup style={{ fontSize: '0.42em', verticalAlign: 'super', marginRight: '0.35em', color: '#6a7a8a' }}>
                        {v.verseNumber}
                      </sup>
                      {v.text}
                    </p>
                  ))}
                </div>
              ) : (
                <p className="font-serif leading-relaxed" style={{ fontSize: fontClamp }}>
                  "{content.text}"
                </p>
              )}
            </>
          );
        })()}

        {/* ── Song ───────────────────────────────────────────── */}
        {content?.type === 'song' && (
          <>
            <p className="font-sans font-semibold tracking-widest mb-1"
               style={{ fontSize: refClamp, color: gold }}>
              {content.title}
            </p>
            {content.sectionLabel && (
              <p className="font-sans uppercase tracking-widest mb-10"
                 style={{ fontSize: 'clamp(0.55rem, 0.9vw, 0.9rem)', color: '#3a4a5a' }}>
                {content.sectionLabel}
              </p>
            )}
            <p className="font-serif leading-relaxed whitespace-pre-line" style={{ fontSize: fontClamp }}>
              {content.lyrics}
            </p>
            {content.artist && (
              <p className="font-sans mt-10 uppercase tracking-widest"
                 style={{ fontSize: 'clamp(0.5rem, 0.8vw, 0.8rem)', color: '#2a3a4a' }}>
                {content.artist}
              </p>
            )}
          </>
        )}

        {/* ── Announcement ───────────────────────────────────── */}
        {content?.type === 'announcement' && (
          <>
            <p className="font-sans font-bold tracking-wide mb-8"
               style={{ fontSize: `clamp(2rem, 5vw, 5.5rem)`, color: gold }}>
              {content.title}
            </p>
            {content.body && (
              <p className="font-serif leading-relaxed whitespace-pre-line"
                 style={{ fontSize: `clamp(1.2rem, 3vw, 3rem)`, color: textCol }}>
                {content.body}
              </p>
            )}
          </>
        )}

        {/* ── Idle ───────────────────────────────────────────── */}
        {!content && (
          <div style={{ opacity: 0.18 }}>
            {church?.logo_url
              ? <img src={church.logo_url} alt={church?.name}
                     style={{ height: '6vh', margin: '0 auto 2vh', filter: 'brightness(0) invert(1)' }} />
              : <div style={{ fontSize: 'clamp(3rem, 8vw, 8rem)', color: gold, marginBottom: '2vh' }}>✝</div>
            }
            <p className="font-sans uppercase tracking-[0.3em]"
               style={{ fontSize: 'clamp(0.6rem, 1.2vw, 1.2rem)', color: textCol }}>
              {church?.name || 'Bible Display'}
            </p>
          </div>
        )}
      </div>

      {/* LIVE indicator */}
      <div className="fixed top-4 right-4 flex items-center gap-1.5 bg-black/40 backdrop-blur-sm px-2.5 py-1 rounded-full pointer-events-none">
        <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
        <span className="font-sans text-[10px] font-bold uppercase tracking-widest text-red-400">Live</span>
      </div>

      {/* Watermark */}
      <div className="fixed bottom-5 left-7 flex items-center gap-1.5 font-serif"
           style={{ fontSize: '0.7rem', color: gold, opacity: 0.7 }}>
        <span aria-hidden="true">✝</span>
        <span>Shema</span>
      </div>
      <div className="fixed bottom-5 right-7 font-sans uppercase tracking-widest"
           style={{ fontSize: '0.55rem', color: '#16222e' }}>
        {church?.name || 'Bible Display'}
      </div>
    </div>
  );
}
