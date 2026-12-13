/**
 * CongregationPage — public, no login required.
 *
 * URL: /c/:slug
 *
 * Members open this on their phone or tablet during the service.
 * It subscribes to Supabase realtime on the live_sessions table and
 * displays the current verse in the church's white-label colours.
 */

import { useState, useEffect } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import ShemaBrand from '../components/ShemaBrand';

export default function CongregationPage() {
  const { slug } = useParams();
  const [searchParams] = useSearchParams();
  const branchId = searchParams.get('branch');
  const [church,  setChurch]  = useState(null);
  const [verse,   setVerse]   = useState(null);
  const [announcements, setAnnouncements] = useState([]);
  const [events, setEvents] = useState([]);
  const [sermons, setSermons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState('');

  // Load church by slug, then subscribe to live_sessions
  useEffect(() => {
    let pollTimer = null;
    let lastUpdatedAt = null;

    async function init() {
      const { data: ch, error: chErr } = await supabase
        .from('churches')
        .select('*')
        .eq('slug', slug)
        .single();

      if (chErr || !ch) { setError('Church not found.'); setLoading(false); return; }
      setChurch(ch);

      const { data: noticeRows } = await supabase
        .from('church_announcements')
        .select('*')
        .eq('church_id', ch.id)
        .eq('status', 'published')
        .order('publish_at', { ascending: false });
      setAnnouncements((noticeRows || []).filter(item => branchId ? (!item.branch_id || item.branch_id === branchId) : !item.branch_id));

      const { data: eventRows } = await supabase
        .from('church_events')
        .select('*')
        .eq('church_id', ch.id)
        .eq('status', 'scheduled')
        .order('starts_at', { ascending: true })
        .limit(5);
      setEvents((eventRows || []).filter(item => branchId ? (!item.branch_id || item.branch_id === branchId) : !item.branch_id));

      const { data: sermonRows } = await supabase.public.getPublishedSermons(slug, branchId || '');
      setSermons(sermonRows || []);

      async function refreshLiveSession() {
        // MySQL mode uses polling; it keeps remote congregation screens live
        // without requiring a hosted realtime service.
        let liveQuery = supabase
          .from('live_sessions')
          .select('*')
          .eq('church_id', ch.id)
          .maybeSingle();
        if (branchId) liveQuery = liveQuery.eq('branch_id', branchId);
        const { data: ls } = await liveQuery;
        if (!ls || ls.updated_at === lastUpdatedAt) return;
        lastUpdatedAt = ls.updated_at;
        if (ls.is_cleared || !ls.verse_reference) setVerse(null);
        else setVerse({ text: ls.verse_text, reference: ls.verse_reference, translationName: ls.translation_name, verses: ls.verses ?? [] });
      }

      await refreshLiveSession();
      pollTimer = setInterval(refreshLiveSession, 2000);
      setLoading(false);

      /* Legacy realtime subscription is intentionally replaced by polling. */
      /* maybeSingle() returns null (not an error) when no row exists yet. */
      /* const { data: ls } = await supabase
        .from('live_sessions')
        .select('*')
        .eq('church_id', ch.id)
        .maybeSingle();

      if (ls && !ls.is_cleared && ls.verse_reference) {
        setVerse({ text: ls.verse_text, reference: ls.verse_reference, translationName: ls.translation_name, verses: ls.verses ?? [] });
      }
      setLoading(false);

      // Subscribe to real-time updates
      channel = supabase
        .channel(`congregation-${ch.id}`)
        .on('postgres_changes', {
          event:  'UPDATE',
          schema: 'public',
          table:  'live_sessions',
          filter: `church_id=eq.${ch.id}`,
        }, payload => {
          const row = payload.new;
          if (row.is_cleared) setVerse(null);
          else if (row.verse_reference) {
            setVerse({ text: row.verse_text, reference: row.verse_reference, translationName: row.translation_name, verses: row.verses ?? [] });
          }
        })
        .subscribe(); */
    }

    init();

    // Cleanup runs when component unmounts or slug changes
    return () => { if (pollTimer) clearInterval(pollTimer); };
  }, [slug, branchId]);

  const gold    = church?.primary_color || '#d4af37';
  const bg      = church?.bg_color      || '#0d1b2a';
  const textCol = church?.text_color    || '#f5ead6';
  const muted   = '#6a7a8a';

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3" style={{ background: bg }}>
        <ShemaBrand size="md" />
        <span className="font-serif text-xl animate-pulse" style={{ color: gold }}>Loading…</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: bg }}>
        <p className="font-sans text-red-400">{error}</p>
      </div>
    );
  }

  const isMulti = verse?.verses?.length > 1;

  return (
    <div className="min-h-screen flex flex-col" style={{ background: bg, color: textCol }}>
      {/* Church header */}
      <header className="px-6 py-4 flex items-center gap-3 border-b" style={{ borderColor: '#1e3050' }}>
        <ShemaBrand size="sm" />
        <span className="h-6 w-px bg-[#243444]" />
        {church.logo_url
          ? <img src={church.logo_url} alt={church.name} className="h-8 w-auto" />
          : <span className="text-2xl select-none" style={{ color: gold }}>✝</span>
        }
        <span className="font-serif text-lg" style={{ color: textCol }}>{church.name}</span>
        <span className="ml-auto font-sans text-xs px-2 py-0.5 rounded-full border animate-pulse"
          style={{ color: gold, borderColor: gold + '40', background: gold + '15' }}>
          LIVE
        </span>
      </header>

      {/* Verse area */}
      {announcements.length > 0 && (
        <section className="px-6 pt-5" aria-label="Church announcements">
          <div className="max-w-3xl mx-auto rounded-2xl border p-4 text-left" style={{ borderColor: gold + '55', background: gold + '0d' }}>
            <p className="font-sans text-[10px] uppercase tracking-[0.25em] mb-3" style={{ color: gold }}>Announcements</p>
            <div className="space-y-3">
              {announcements.slice(0, 3).map(item => (
                <article key={item.id} className="border-b last:border-0 pb-3 last:pb-0" style={{ borderColor: '#243444' }}>
                  <h2 className="font-serif text-lg" style={{ color: textCol }}>{item.title}</h2>
                  <p className="font-sans text-sm mt-1 whitespace-pre-wrap" style={{ color: muted }}>{item.body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}

      {events.length > 0 && (
        <section className="px-6 pt-5" aria-label="Upcoming church events">
          <div className="max-w-3xl mx-auto rounded-2xl border p-4 text-left" style={{ borderColor: '#243444', background: '#0d1b2a' }}>
            <p className="font-sans text-[10px] uppercase tracking-[0.25em] mb-3" style={{ color: gold }}>Upcoming events</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {events.slice(0, 4).map(item => {
                const start = new Date(String(item.starts_at).replace(' ', 'T'));
                return (
                  <article key={item.id} className="rounded-xl border p-3" style={{ borderColor: '#243444' }}>
                    <h2 className="font-sans font-semibold" style={{ color: textCol }}>{item.title}</h2>
                    <p className="font-sans text-xs mt-1" style={{ color: gold }}>{Number.isNaN(start.getTime()) ? item.starts_at : start.toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</p>
                    <p className="font-sans text-xs mt-1" style={{ color: muted }}>{item.location || 'Church location'}{item.branch_id ? ' · Branch event' : ' · Whole church'}</p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {sermons.length > 0 && (
        <section className="px-6 pt-5" aria-label="Published sermons">
          <div className="max-w-3xl mx-auto rounded-2xl border p-4 text-left" style={{ borderColor: '#243444', background: '#0d1b2a' }}>
            <p className="font-sans text-[10px] uppercase tracking-[0.25em] mb-3" style={{ color: gold }}>Recent sermons</p>
            <div className="space-y-2">
              {sermons.slice(0, 4).map(item => (
                <article key={item.id} className="flex items-center justify-between gap-4 border-b last:border-0 pb-2 last:pb-0" style={{ borderColor: '#243444' }}>
                  <div className="min-w-0"><h2 className="font-sans font-semibold" style={{ color: textCol }}>{item.title}</h2><p className="font-sans text-xs mt-1" style={{ color: muted }}>{item.preacher || 'Church sermon'}</p>{item.media?.map(media => media.storage_url && media.media_type === 'audio' ? <audio key={media.id} controls preload="none" src={media.storage_url} className="mt-3 w-full max-w-sm" /> : null)}{item.transcripts?.[0] && <details className="mt-2"><summary className="font-sans text-xs cursor-pointer" style={{ color: gold }}>Read approved transcript</summary><p className="font-sans text-sm mt-2 whitespace-pre-wrap leading-relaxed" style={{ color: muted }}>{item.transcripts[0].transcript_text}</p></details>}</div>
                  <span className="font-sans text-xs shrink-0" style={{ color: gold }}>{new Date(`${item.sermon_date}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}

      <main className="flex-1 flex flex-col items-center justify-center px-6 py-12 text-center">
        {verse ? (
          <>
            {isMulti ? (
              <div className="space-y-4 max-w-2xl mb-8 text-2xl sm:text-3xl font-serif leading-relaxed">
                {verse.verses.map(v => (
                  <p key={v.verseNumber}>
                    <sup className="font-sans" style={{ fontSize: '0.45em', verticalAlign: 'super', marginRight: '0.3em', color: '#8a9aaa' }}>
                      {v.verseNumber}
                    </sup>
                    {v.text}
                  </p>
                ))}
              </div>
            ) : (
              <blockquote className="text-2xl sm:text-3xl font-serif leading-relaxed mb-8 max-w-2xl">
                "{verse.text}"
              </blockquote>
            )}
            <p className="font-sans font-semibold text-xl tracking-wide" style={{ color: gold }}>{verse.reference}</p>
            <p className="font-sans text-xs mt-2 uppercase tracking-widest" style={{ color: muted }}>{verse.translationName}</p>
          </>
        ) : (
          <div className="text-center">
            <p className="text-5xl mb-6 select-none" style={{ color: gold + '40' }}>✝</p>
            <p className="font-serif text-xl italic" style={{ color: muted }}>
              Waiting for the next scripture…
            </p>
            <p className="font-sans text-xs mt-3" style={{ color: '#3a4a5a' }}>
              {church.name} · Follow along
            </p>
          </div>
        )}
      </main>

      <footer className="text-center py-3 font-sans text-xs" style={{ color: '#2a3a4a' }}>
        ✝ Shema · {church.name}
      </footer>
    </div>
  );
}
