import { useState, useEffect, useRef, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import {
  fetchVerseContent, loadTranslationList, formatReference,
  buildTranscriptContext, buildPassageContext, exportSessionText,
  findLastVerse,
} from '../lib/bibleApi';
import { claudeDetectReferences, claudeGenerateCrossRefs } from '../lib/claudeApi';
import {
  CONFIDENCE_THRESHOLD, TRANSCRIPT_WINDOW_MS, MAX_CONTEXT_PASSAGES,
  CHUNK_WORD_LIMIT, CHUNK_SILENCE_MS, FREE_TRANSLATIONS, CHAPTER_COUNTS,
} from '../lib/constants';
import VerseDisplay          from '../components/VerseDisplay';
import CrossReferencePanel   from '../components/CrossReferencePanel';
import DisambiguationModal   from '../components/DisambiguationModal';
import SelectionPopup        from '../components/SelectionPopup';
import SchedulePanel         from '../components/SchedulePanel';

export default function OperatorPage() {
  const { profile, church, signOut, isLocalMode } = useAuth();

  // ── Verse state ───────────────────────────────────────────
  const [currentVerse,   setCurrentVerse]   = useState(null);
  const [isLoadingVerse, setIsLoadingVerse] = useState(false);
  const [crossRefs,      setCrossRefs]      = useState([]);
  const [isLoadingXRefs, setIsLoadingXRefs] = useState(false);
  const [disambigQueue,  setDisambigQueue]  = useState([]);

  // ── Translations ──────────────────────────────────────────
  const [translations,        setTranslations]        = useState(FREE_TRANSLATIONS);
  const [selectedTranslation, setSelectedTranslation] = useState(FREE_TRANSLATIONS[0]);

  // ── Sermon ────────────────────────────────────────────────
  const [sermon,      setSermon]      = useState(null);
  const [sermonTitle, setSermonTitle] = useState('');

  // ── Voice ─────────────────────────────────────────────────
  const [isListening,     setIsListening]     = useState(false);
  const [liveTranscript,  setLiveTranscript]  = useState('');
  const [isProcessingNLP, setIsProcessingNLP] = useState(false);

  // ── UI ────────────────────────────────────────────────────
  const [manualInput,      setManualInput]      = useState('');
  const [isManualLoading,  setIsManualLoading]  = useState(false);
  const [error,            setError]            = useState(null);
  const [session,          setSession]          = useState([]);
  const [showCongLink,     setShowCongLink]     = useState(false);
  const [copied,           setCopied]           = useState(false);
  const [showSettings,     setShowSettings]     = useState(false);
  const [settingsAnthKey,  setSettingsAnthKey]  = useState('');
  const [settingsBibleKey, setSettingsBibleKey] = useState('');
  const [settingsSaving,   setSettingsSaving]   = useState(false);
  const [settingsSaved,    setSettingsSaved]    = useState(false);
  const [selectionPopup,   setSelectionPopup]   = useState(null);
  const [projFontSize,     setProjFontSize]     = useState(3);
  const [isProjecting,     setIsProjecting]     = useState(false);
  const [toast,            setToast]            = useState(null);
  const toastTimerRef = useRef(null);

  // ── New dashboard UI state ────────────────────────────────
  const [sidebarTab,   setSidebarTab]   = useState('queue');
  const [showInputBar, setShowInputBar] = useState(false);

  // ── Refs ──────────────────────────────────────────────────
  const recognitionRef      = useRef(null);
  const transcriptChunksRef = useRef([]);
  const passageContextRef   = useRef([]);
  const processingLockRef   = useRef(false);
  const chunkBufferRef      = useRef('');
  const chunkTimerRef       = useRef(null);
  const currentVerseRef     = useRef(null);
  const broadcastRef        = useRef(null);
  const projWindowRef       = useRef(null);
  const projCheckRef        = useRef(null);
  currentVerseRef.current = currentVerse;

  // ── BroadcastChannel ─────────────────────────────────────
  useEffect(() => {
    const bc = new BroadcastChannel('bible-live');
    broadcastRef.current = bc;
    return () => { bc.close(); broadcastRef.current = null; clearInterval(projCheckRef.current); };
  }, []);

  const congUrl      = church ? `${window.location.origin}/c/${church.slug}` : '';
  const projUrl      = church ? `${window.location.origin}/projection/${church.id}?fontSize=${projFontSize}` : '';
  const colors       = { primary: church?.primary_color, bg: church?.bg_color, text: church?.text_color };
  const anthropicKey = church?.anthropic_key || localStorage.getItem('bible_app_anthropic_key') || '';

  function openProjectionWindow() {
    const win = window.open(projUrl, 'projection', 'width=1920,height=1080,menubar=no,toolbar=no,location=no,status=no');
    projWindowRef.current = win;
    setIsProjecting(true);
    clearInterval(projCheckRef.current);
    projCheckRef.current = setInterval(() => {
      if (!projWindowRef.current || projWindowRef.current.closed) {
        setIsProjecting(false);
        projWindowRef.current = null;
        clearInterval(projCheckRef.current);
      }
    }, 1000);
    if (currentVerseRef.current) {
      setTimeout(() => { broadcastRef.current?.postMessage({ type: 'verse', verse: currentVerseRef.current }); }, 1200);
    }
  }

  // ── Auto-open settings if no API key ─────────────────────
  useEffect(() => {
    if (!church?.anthropic_key && !localStorage.getItem('bible_app_anthropic_key')) {
      setShowSettings(true);
    }
  }, [church]);

  // ── Load translations + create/load sermon ────────────────
  useEffect(() => {
    if (!church) return;
    loadTranslationList(church.apibible_key).then(list => {
      setTranslations(list);
      if (church.default_translation) {
        const found = list.find(t => t.id === church.default_translation);
        if (found) setSelectedTranslation(found);
      }
    });
    if (isLocalMode) {
      setSermonTitle(`Sermon — ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`);
      return;
    }
    const today = new Date().toISOString().split('T')[0];
    supabase.from('sermons').select('*').eq('church_id', church.id).eq('sermon_date', today)
      .order('created_at', { ascending: false }).limit(1)
      .then(async ({ data }) => {
        if (data?.length) { setSermon(data[0]); setSermonTitle(data[0].title); }
        else {
          const title = `Sermon — ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`;
          const { data: newSermon } = await supabase.from('sermons').insert({ church_id: church.id, title }).select().single();
          setSermon(newSermon); setSermonTitle(newSermon?.title ?? title);
        }
      });
  }, [church]);

  // ── Persist sermon title ──────────────────────────────────
  const titleTimerRef = useRef(null);
  function handleTitleChange(val) {
    setSermonTitle(val);
    if (isLocalMode) return;
    clearTimeout(titleTimerRef.current);
    titleTimerRef.current = setTimeout(async () => {
      if (sermon?.id) await supabase.from('sermons').update({ title: val }).eq('id', sermon.id);
    }, 800);
  }

  // ── Push verse to Supabase ────────────────────────────────
  const pushVerseToSupabase = useCallback(async (verse) => {
    if (!church || isLocalMode) return;
    await supabase.from('live_sessions').upsert({
      church_id: church.id, verse_text: verse.text, verse_reference: verse.reference,
      translation_name: verse.translationName, verses: verse.verses ?? [],
      is_cleared: false, updated_at: new Date().toISOString(),
    }, { onConflict: 'church_id' });
    if (sermon?.id) {
      await supabase.from('sermon_verses').insert({
        sermon_id: sermon.id, reference: verse.reference, book: verse.book,
        chapter: verse.chapter, verse_start: verse.verseStart, verse_end: verse.verseEnd,
        verse_text: verse.text, verses: verse.verses ?? [], translation_name: verse.translationName,
      });
    }
  }, [church, sermon]);

  // ── Toast ─────────────────────────────────────────────────
  function showToast(msg) {
    setToast(msg);
    clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 2500);
  }

  // ── Translation voice command detection ───────────────────
  const SWITCH_INTENT = /\b(switch|change|use|go\s+to|read\s+in|read\s+that\s+in|read\s+it\s+in|set|select|try)\b/i;
  const SKIP_WORDS    = new Set(['version', 'translation', 'bible', 'the', 'standard', 'international', 'literal', 'basic']);

  function detectTranslationCommand(text) {
    if (!SWITCH_INTENT.test(text)) return null;
    const lower = text.toLowerCase();
    for (const t of translations) {
      if (new RegExp(`\\b${t.abbreviation.toLowerCase()}\\b`).test(lower)) return t;
    }
    for (const t of translations) {
      const words = t.name.toLowerCase().split(/\s+/).filter(w => w.length > 3 && !SKIP_WORDS.has(w));
      if (words.length > 0 && words.some(w => lower.includes(w))) return t;
    }
    return null;
  }

  // ── Load and display verse ────────────────────────────────
  const loadAndDisplayVerse = useCallback(async (ref, translationOverride) => {
    if (processingLockRef.current) return;
    processingLockRef.current = true;
    setIsLoadingVerse(true); setError(null);
    const translation = translationOverride || selectedTranslation;
    try {
      const result    = await fetchVerseContent(church?.apibible_key, translation, ref.book, ref.chapter, ref.verseStart, ref.verseEnd);
      const reference = formatReference(ref);
      const verse = {
        book: ref.book, chapter: ref.chapter,
        verseStart: ref.verseStart, verseEnd: ref.verseEnd ?? ref.verseStart,
        text: result.text, verses: result.verses,
        reference, translationName: translation.name, timestamp: Date.now(),
      };
      setCurrentVerse(verse);
      broadcastRef.current?.postMessage({ type: 'verse', verse });
      setSession(prev => [...prev, verse]);
      passageContextRef.current = [...passageContextRef.current, verse].slice(-MAX_CONTEXT_PASSAGES);
      processingLockRef.current = false;
      pushVerseToSupabase(verse);

      setIsLoadingXRefs(true); setCrossRefs([]);
      claudeGenerateCrossRefs(anthropicKey, reference, result.text)
        .then(async xrefData => {
          const enriched = await Promise.allSettled(
            (xrefData.crossReferences ?? []).map(async xref => {
              try {
                const r = await fetchVerseContent(church?.apibible_key, selectedTranslation, xref.book, xref.chapter, xref.verseStart, xref.verseEnd);
                return { ...xref, text: r.text };
              } catch { return xref; }
            })
          );
          setCrossRefs(enriched.filter(r => r.status === 'fulfilled').map(r => r.value));
        })
        .catch(err => console.warn('Cross-ref error:', err.message))
        .finally(() => setIsLoadingXRefs(false));

    } catch (err) {
      const notFound = /404|not found|no verse|failed to fetch|networkerror/i.test(err.message);
      setError(notFound ? `${formatReference(ref)} is not available.` : `Could not load verse: ${err.message}`);
    } finally { setIsLoadingVerse(false); processingLockRef.current = false; }
  }, [church, selectedTranslation, pushVerseToSupabase]);

  // ── Navigation commands ───────────────────────────────────
  const NAV_PATTERNS = [
    { re: /\bnext\s+chapter\b/i,                              action: 'nextChapter'  },
    { re: /\b(?:previous|prev|go\s+back\s+a?)\s+chapter\b/i, action: 'prevChapter'  },
    { re: /\b(?:last|final)\s+chapter\b/i,                   action: 'lastChapter'  },
    { re: /\bfirst\s+chapter\b/i,                            action: 'firstChapter' },
    { re: /\bnext\s+verse\b/i,                               action: 'nextVerse'    },
    { re: /\b(?:previous|prev)\s+verse\b/i,                  action: 'prevVerse'    },
    { re: /\b(?:last|final)\s+verse\b/i,                     action: 'lastVerse'    },
    { re: /\bfirst\s+verse\b/i,                              action: 'firstVerse'   },
    { re: /^\s*next\s*$/i,                                   action: 'nextVerse'    },
    { re: /^\s*(?:previous|prev|go\s+back)\s*$/i,            action: 'prevVerse'    },
  ];

  function resolveNavRef(action, verse) {
    if (!verse) return null;
    const { book, chapter, verseStart } = verse;
    if (action === 'nextVerse')    return { book, chapter, verseStart: verseStart + 1 };
    if (action === 'prevVerse')    return { book, chapter, verseStart: Math.max(1, verseStart - 1) };
    if (action === 'firstVerse')   return { book, chapter, verseStart: 1 };
    if (action === 'nextChapter')  return { book, chapter: chapter + 1, verseStart: 1 };
    if (action === 'prevChapter')  return { book, chapter: Math.max(1, chapter - 1), verseStart: 1 };
    if (action === 'firstChapter') return { book, chapter: 1, verseStart: 1 };
    if (action === 'lastChapter')  return { book, chapter: CHAPTER_COUNTS[book] ?? chapter, verseStart: 1 };
    return null;
  }

  async function resolveLastVerse(verse) {
    if (!verse) return null;
    const last = await findLastVerse(church?.apibible_key, selectedTranslation, verse.book, verse.chapter);
    return { book: verse.book, chapter: verse.chapter, verseStart: last };
  }

  // ── NLP ───────────────────────────────────────────────────
  const processChunk = useCallback(async (chunk) => {
    if (!chunk.trim() || !anthropicKey) return;
    const translationMatch = detectTranslationCommand(chunk);
    if (translationMatch) {
      setSelectedTranslation(translationMatch);
      showToast(`Switched to ${translationMatch.name} (${translationMatch.abbreviation})`);
      if (currentVerseRef.current) await loadAndDisplayVerse(currentVerseRef.current, translationMatch);
      return;
    }
    for (const { re, action } of NAV_PATTERNS) {
      if (re.test(chunk)) {
        const nav = action === 'lastVerse'
          ? await resolveLastVerse(currentVerseRef.current)
          : resolveNavRef(action, currentVerseRef.current);
        if (nav) { await loadAndDisplayVerse(nav); return; }
        break;
      }
    }
    setIsProcessingNLP(true);
    try {
      const result = await claudeDetectReferences(
        anthropicKey,
        buildTranscriptContext(transcriptChunksRef.current, TRANSCRIPT_WINDOW_MS),
        buildPassageContext(passageContextRef.current, MAX_CONTEXT_PASSAGES),
        chunk
      );
      for (const ref of result.references ?? []) {
        if (ref.confidence >= CONFIDENCE_THRESHOLD) { await loadAndDisplayVerse(ref); break; }
        else if (ref.confidence >= 0.5) setDisambigQueue(prev => [...prev, ref]);
      }
    } catch (err) { console.warn('NLP error:', err.message); }
    finally { setIsProcessingNLP(false); }
  }, [church, loadAndDisplayVerse]);

  const flushChunkBuffer = useCallback(() => {
    const chunk = chunkBufferRef.current.trim();
    if (!chunk) return;
    chunkBufferRef.current = '';
    const now = Date.now();
    transcriptChunksRef.current.push({ text: chunk, timestamp: now });
    transcriptChunksRef.current = transcriptChunksRef.current.filter(c => c.timestamp > now - TRANSCRIPT_WINDOW_MS);
    processChunk(chunk);
  }, [processChunk]);

  // ── Voice recognition ─────────────────────────────────────
  const startListening = useCallback(() => {
    const SR = window.SpeechRecognition ?? window.webkitSpeechRecognition;
    if (!SR) { setError('Speech recognition requires Chrome or Edge.'); return; }
    const rec = new SR();
    rec.continuous = true; rec.interimResults = true; rec.lang = 'en-US';
    recognitionRef.current = rec;
    rec.onresult = event => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          const spoken = event.results[i][0].transcript;
          chunkBufferRef.current += ' ' + spoken;
          setLiveTranscript(prev => prev + ' ' + spoken);
          clearTimeout(chunkTimerRef.current);
          chunkTimerRef.current = setTimeout(flushChunkBuffer, CHUNK_SILENCE_MS);
          if (chunkBufferRef.current.trim().split(/\s+/).length >= CHUNK_WORD_LIMIT) flushChunkBuffer();
        }
      }
    };
    rec.onerror = e => {
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      if (e.error === 'network') {
        rec.onend = null; recognitionRef.current = null; setIsListening(false);
        setError('Speech recognition requires an internet connection. Use the manual input box instead.');
        return;
      }
      setError(`Mic: ${e.error}`);
    };
    rec.onend = () => { if (recognitionRef.current === rec) try { rec.start(); } catch {} };
    rec.start();
    setIsListening(true);
  }, [flushChunkBuffer]);

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      recognitionRef.current.onend = null;
      recognitionRef.current.stop();
      recognitionRef.current = null;
    }
    clearTimeout(chunkTimerRef.current);
    flushChunkBuffer();
    setIsListening(false);
  }, [flushChunkBuffer]);

  // ── Clear display ─────────────────────────────────────────
  async function clearDisplay() {
    setCurrentVerse(null);
    broadcastRef.current?.postMessage({ type: 'clear' });
    if (church && !isLocalMode) {
      await supabase.from('live_sessions').upsert(
        { church_id: church.id, is_cleared: true, updated_at: new Date().toISOString() },
        { onConflict: 'church_id' }
      );
    }
  }

  // ── Direct reference parser ───────────────────────────────
  function parseDirectRef(input) {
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

  // ── Manual lookup ─────────────────────────────────────────
  async function handleManualSubmit(e) {
    e.preventDefault();
    const input = manualInput.trim();
    if (!input || isManualLoading) return;

    const translationMatch = detectTranslationCommand(input);
    if (translationMatch) {
      setSelectedTranslation(translationMatch);
      showToast(`Switched to ${translationMatch.name} (${translationMatch.abbreviation})`);
      if (currentVerseRef.current) await loadAndDisplayVerse(currentVerseRef.current, translationMatch);
      setManualInput(''); return;
    }
    for (const { re, action } of NAV_PATTERNS) {
      if (re.test(input)) {
        const nav = action === 'lastVerse'
          ? await resolveLastVerse(currentVerseRef.current)
          : resolveNavRef(action, currentVerseRef.current);
        if (nav) { await loadAndDisplayVerse(nav); setManualInput(''); }
        else setError('No verse loaded yet — load a verse first to navigate.');
        return;
      }
    }
    const direct = parseDirectRef(input);
    if (direct) { await loadAndDisplayVerse(direct); setManualInput(''); return; }

    setIsManualLoading(true); setError(null);
    try {
      const result = await claudeDetectReferences(anthropicKey, '', '', input);
      const refs = result.references ?? [];
      if (!refs.length) setError(`Could not parse "${input}" as a Bible reference.`);
      else { await loadAndDisplayVerse(refs[0]); setManualInput(''); }
    } catch (err) {
      const msg = err.message ?? '';
      if (/credit balance|too low|billing/i.test(msg))
        setError('Anthropic API credits exhausted — please top up at console.anthropic.com.');
      else
        setError(`Lookup failed: ${msg}`);
    } finally { setIsManualLoading(false); }
  }

  // ── Cross-ref click-through ───────────────────────────────
  function handleSelectCrossRef(ref) {
    if (ref.text) {
      const verse = { ...ref, text: ref.text, verses: [], translationName: selectedTranslation.name, timestamp: Date.now() };
      setCurrentVerse(verse);
      pushVerseToSupabase(verse);
    } else {
      loadAndDisplayVerse({ book: ref.book, chapter: ref.chapter, verseStart: ref.verseStart, verseEnd: ref.verseEnd });
    }
    setSidebarTab('queue');
  }

  // ── Text-selection → verse preview ───────────────────────
  async function handleMouseUp(e) {
    const tag = e.target?.tagName;
    if (['INPUT','TEXTAREA','SELECT','BUTTON','A'].includes(tag)) return;
    if (e.target?.closest?.('[data-selection-popup]')) return;
    const selection = window.getSelection();
    const text = selection?.toString().trim();
    if (!text || text.length < 4) { setSelectionPopup(null); return; }
    if (!anthropicKey) return;
    const range = selection.rangeCount ? selection.getRangeAt(0) : null;
    if (!range) return;
    const rect = range.getBoundingClientRect();
    if (!rect.width && !rect.height) return;
    setSelectionPopup({ x: rect.left + rect.width / 2, y: rect.top, text, loading: true, verse: null });
    try {
      const result = await claudeDetectReferences(anthropicKey, '', buildPassageContext(passageContextRef.current, MAX_CONTEXT_PASSAGES), text);
      const ref = result.references?.[0];
      if (ref && ref.confidence >= 0.5) {
        const apiBibleKey = church?.apibible_key || localStorage.getItem('bible_app_apibible_key') || '';
        const content = await fetchVerseContent(apiBibleKey, selectedTranslation, ref.book, ref.chapter, ref.verseStart, ref.verseEnd);
        setSelectionPopup(prev => prev ? { ...prev, loading: false, verse: { ...ref, text: content.text, verses: content.verses ?? [], reference: formatReference(ref), translationName: selectedTranslation.name, timestamp: Date.now() } } : null);
      } else {
        setSelectionPopup(prev => prev ? { ...prev, loading: false, verse: null } : null);
      }
    } catch { setSelectionPopup(null); }
  }

  function confirmSelectionVerse(verse) {
    setCurrentVerse(verse);
    setSession(prev => [...prev, verse]);
    passageContextRef.current = [...passageContextRef.current, verse].slice(-MAX_CONTEXT_PASSAGES);
    pushVerseToSupabase(verse);
    setSelectionPopup(null);
    window.getSelection()?.removeAllRanges();
    setIsLoadingXRefs(true); setCrossRefs([]);
    const apiBibleKey = church?.apibible_key || localStorage.getItem('bible_app_apibible_key') || '';
    claudeGenerateCrossRefs(anthropicKey, verse.reference, verse.text)
      .then(async xrefData => {
        const enriched = await Promise.allSettled(
          (xrefData.crossReferences ?? []).map(async xref => {
            try {
              const r = await fetchVerseContent(apiBibleKey, selectedTranslation, xref.book, xref.chapter, xref.verseStart, xref.verseEnd);
              return { ...xref, text: r.text };
            } catch { return xref; }
          })
        );
        setCrossRefs(enriched.filter(r => r.status === 'fulfilled').map(r => r.value));
      })
      .catch(() => {})
      .finally(() => setIsLoadingXRefs(false));
  }

  // ── Save API keys ─────────────────────────────────────────
  async function handleSaveApiKeys(e) {
    e.preventDefault();
    setSettingsSaving(true);
    const anthKey  = settingsAnthKey.trim();
    const bibleKey = settingsBibleKey.trim();
    if (anthKey)  localStorage.setItem('bible_app_anthropic_key', anthKey);
    if (bibleKey) localStorage.setItem('bible_app_apibible_key',  bibleKey);
    if (church?.id && !isLocalMode) {
      const updates = {};
      if (anthKey)  updates.anthropic_key = anthKey;
      if (bibleKey) updates.apibible_key  = bibleKey;
      if (Object.keys(updates).length) {
        await supabase.from('churches').update(updates).eq('id', church.id).then(() => {});
      }
    }
    setSettingsSaving(false); setSettingsSaved(true);
    setTimeout(() => window.location.reload(), 800);
  }

  const broadcast = useCallback((msg) => { broadcastRef.current?.postMessage(msg); }, []);

  // ── Dashboard helpers ─────────────────────────────────────
  function handleLiveToggle() {
    if (isProjecting) {
      projWindowRef.current?.close();
      projWindowRef.current = null;
      setIsProjecting(false);
      clearInterval(projCheckRef.current);
    } else {
      openProjectionWindow();
    }
  }

  function handleNextVerse() {
    if (!currentVerse) return;
    const nav = resolveNavRef('nextVerse', currentVerse);
    if (nav) loadAndDisplayVerse(nav);
  }

  function handlePrevVerse() {
    if (!currentVerse) return;
    const nav = resolveNavRef('prevVerse', currentVerse);
    if (nav) loadAndDisplayVerse(nav);
  }

  // ── Sidebar tab definitions ───────────────────────────────
  const SIDEBAR_TABS = [
    { key: 'queue',      label: 'Queue'      },
    { key: 'schedule',   label: 'Schedule'   },
    { key: 'crossrefs',  label: 'Refs'       },
    { key: 'transcript', label: 'Transcript' },
  ];

  // ─────────────────────────────────────────────────────────
  return (
    <div
      className="h-screen flex overflow-hidden bg-[#101415] text-[#e0e3e5] font-inter select-none"
      onMouseUp={handleMouseUp}
    >
      {/* ── Overlays ───────────────────────────────────────── */}
      <SelectionPopup
        popup={selectionPopup}
        onDisplay={confirmSelectionVerse}
        onDismiss={() => { setSelectionPopup(null); window.getSelection()?.removeAllRanges(); }}
        colors={colors}
      />
      <DisambiguationModal
        item={disambigQueue[0] ?? null}
        onAccept={item => { setDisambigQueue(prev => prev.filter(i => i !== item)); loadAndDisplayVerse(item); }}
        onDismiss={() => setDisambigQueue(prev => prev.slice(1))}
      />

      {/* ── Side Navigation ────────────────────────────────── */}
      <aside className="hidden md:flex flex-col w-20 lg:w-64 bg-[#191c1e] border-r border-[#4e4639]/10 h-full shrink-0">
        <div className="h-16 flex items-center px-5 lg:px-6 border-b border-[#4e4639]/10">
          {church?.logo_url
            ? <img src={church.logo_url} alt={church.name} className="h-8 w-auto shrink-0" />
            : <span className="material-symbols-outlined text-[#e9c176] text-3xl shrink-0">menu_book</span>
          }
          <span className="font-playfair text-xl font-semibold text-[#e9c176] hidden lg:block ml-3 tracking-tight truncate">
            {church?.name || 'Reverent'}
          </span>
        </div>

        <nav className="flex-1 px-3 lg:px-4 mt-6 space-y-1">
          <div className="flex items-center px-4 py-3 bg-[#c5a059] text-[#4e3700] rounded-xl cursor-default">
            <span className="material-symbols-outlined text-xl">dashboard</span>
            <span className="ml-4 text-xs font-bold uppercase tracking-widest hidden lg:block">Dashboard</span>
          </div>
          <Link to="/archive" className="flex items-center px-4 py-3 text-[#d1c5b4] hover:text-[#e9c176] rounded-xl transition-colors">
            <span className="material-symbols-outlined text-xl">search</span>
            <span className="ml-4 text-xs font-bold uppercase tracking-widest hidden lg:block">Archive</span>
          </Link>
          <Link to="/songs" className="flex items-center px-4 py-3 text-[#d1c5b4] hover:text-[#e9c176] rounded-xl transition-colors">
            <span className="material-symbols-outlined text-xl">queue_music</span>
            <span className="ml-4 text-xs font-bold uppercase tracking-widest hidden lg:block">Songs</span>
          </Link>
          <Link to="/admin" className="flex items-center px-4 py-3 text-[#d1c5b4] hover:text-[#e9c176] rounded-xl transition-colors">
            <span className="material-symbols-outlined text-xl">admin_panel_settings</span>
            <span className="ml-4 text-xs font-bold uppercase tracking-widest hidden lg:block">Admin</span>
          </Link>
          <button
            onClick={() => { setShowSettings(p => !p); setSettingsSaved(false); setSettingsAnthKey(''); setSettingsBibleKey(''); }}
            className="w-full flex items-center px-4 py-3 text-[#d1c5b4] hover:text-[#e9c176] rounded-xl transition-colors"
          >
            <span className="material-symbols-outlined text-xl">settings</span>
            <span className="ml-4 text-xs font-bold uppercase tracking-widest hidden lg:block">Settings</span>
          </button>
        </nav>

        <div className="p-4 lg:p-6 border-t border-[#4e4639]/10">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-full bg-[#3a4a5f] flex items-center justify-center text-[#a9bad3] font-bold text-sm shrink-0">
              {profile?.full_name?.slice(0, 2).toUpperCase() || 'U'}
            </div>
            <div className="hidden lg:block min-w-0">
              <p className="text-sm font-bold truncate">{profile?.full_name || 'User'}</p>
              <button onClick={signOut} className="text-xs text-[#d1c5b4] hover:text-[#ffb4ab] transition-colors">
                Sign out
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* ── Main Workspace ──────────────────────────────────── */}
      <main className="flex-1 flex flex-col min-w-0">

        {/* ── Top Bar ──────────────────────────────────────── */}
        <header className="h-16 flex items-center justify-between px-4 lg:px-8 bg-[#101415] border-b border-[#4e4639]/10 z-10 shrink-0">
          <div className="flex items-center space-x-4 min-w-0">
            {/* Live indicator */}
            <div className={`flex items-center px-3 py-1 rounded-full border shrink-0 transition-colors ${isListening ? 'bg-[#93000a]/30 border-[#ffb4ab]/20' : 'bg-[#272a2c] border-[#4e4639]/20'}`}>
              <span className={`w-2 h-2 rounded-full mr-2 transition-colors ${isListening ? 'bg-[#ffb4ab] animate-pulse' : 'bg-[#9a8f80]'}`} />
              <span className={`text-[10px] font-bold tracking-widest transition-colors ${isListening ? 'text-[#ffb4ab]' : 'text-[#d1c5b4] opacity-50'}`}>
                {isListening ? 'CURRENTLY LIVE' : 'STANDBY'}
              </span>
            </div>
            {/* Sermon title */}
            <input
              value={sermonTitle}
              onChange={e => handleTitleChange(e.target.value)}
              className="text-sm text-[#d1c5b4] opacity-60 bg-transparent border-b border-transparent hover:border-[#4e4639] focus:border-[#e9c176] focus:outline-none focus:opacity-100 truncate min-w-0 max-w-[180px] lg:max-w-xs transition-colors"
              title="Click to rename sermon"
            />
          </div>

          <div className="flex items-center space-x-3 lg:space-x-5 shrink-0">
            {/* NLP indicator */}
            {isProcessingNLP && (
              <span className="hidden sm:flex items-center gap-1.5 bg-blue-950/40 text-blue-300 border border-blue-800/30 px-2 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider animate-pulse">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-400" />Detecting…
              </span>
            )}

            {/* Voice button */}
            <div className="relative group">
              <button
                onClick={isListening ? stopListening : startListening}
                className={`flex items-center justify-center w-11 h-9 rounded-full border border-[#e9c176]/20 overflow-hidden transition-all ${isListening ? 'bg-[#e9c176]' : 'bg-[#272a2c] hover:bg-[#323537]'}`}
                title={isListening ? 'Stop listening' : 'Start listening'}
              >
                <div
                  className={`waveform-container ${isListening ? 'active' : ''}`}
                  style={{ display: isListening ? 'flex' : 'none' }}
                >
                  {[40, 60, 80, 60, 40].map((h, i) => (
                    <div key={i} className="voice-bar voice-bar-dark" style={{ height: h + '%' }} />
                  ))}
                </div>
                {!isListening && (
                  <span className="material-symbols-outlined text-[#e9c176] text-sm">mic</span>
                )}
              </button>
              <div className={`absolute top-11 left-1/2 -translate-x-1/2 bg-[#c5a059] text-[#4e3700] px-3 py-1 rounded text-[9px] font-bold whitespace-nowrap pointer-events-none border border-[#e9c176]/20 transition-opacity z-50 ${isListening ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}>
                {isListening ? 'ACTIVE — CLICK TO STOP' : 'CLICK TO LISTEN'}
              </div>
            </div>

            {/* GO LIVE toggle */}
            <div className="flex items-center space-x-2">
              <span className="text-[10px] font-bold tracking-widest text-[#d1c5b4] opacity-70 hidden sm:block">GO LIVE</span>
              <button
                onClick={handleLiveToggle}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${isProjecting ? 'bg-[#c5a059]' : 'bg-[#323537]'}`}
                title={isProjecting ? 'Close projection window' : 'Open projection window'}
              >
                <span className={`inline-block h-4 w-4 transform rounded-full bg-[#e0e3e5] transition duration-200 ${isProjecting ? 'translate-x-6' : 'translate-x-1'}`} />
              </button>
            </div>

            <div className="h-7 w-px bg-[#4e4639]/20 hidden sm:block" />

            {/* Translation selector */}
            <select
              value={selectedTranslation.id}
              onChange={e => { const t = translations.find(t => t.id === e.target.value); if (t) setSelectedTranslation(t); }}
              className="bg-[#1d2022] border border-[#4e4639]/30 text-[#d1c5b4] text-xs rounded-lg px-2 py-1 focus:outline-none focus:border-[#e9c176]/50 hidden lg:block"
            >
              {translations.map(t => <option key={t.id} value={t.id}>{t.abbreviation}</option>)}
            </select>

            {/* Share link */}
            <button
              onClick={() => setShowCongLink(p => !p)}
              className={`transition-colors ${showCongLink ? 'text-[#e9c176]' : 'text-[#d1c5b4] hover:text-[#e9c176]'}`}
              title="Congregation & projection links"
            >
              <span className="material-symbols-outlined text-sm">link</span>
            </button>
          </div>
        </header>

        {/* ── Collapsible panels ────────────────────────────── */}
        {showCongLink && (
          <div className="bg-[#191c1e] border-b border-[#4e4639]/10 px-6 py-3 shrink-0">
            <div className="flex flex-wrap gap-6 text-sm">
              <div>
                <p className="text-[10px] font-bold text-[#9a8f80] uppercase tracking-widest mb-1">Congregation View</p>
                <div className="flex items-center gap-2">
                  <span className="text-[#d1c5b4] bg-[#272a2c] border border-[#4e4639]/20 px-3 py-1 rounded-lg text-xs font-mono">
                    {congUrl || 'No church configured'}
                  </span>
                  {congUrl && (
                    <button
                      onClick={() => { navigator.clipboard.writeText(congUrl); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
                      className="text-xs text-[#e9c176] hover:underline font-bold"
                    >
                      {copied ? 'Copied!' : 'Copy'}
                    </button>
                  )}
                </div>
              </div>
              <div>
                <p className="text-[10px] font-bold text-[#9a8f80] uppercase tracking-widest mb-1">Projection Screen</p>
                <button
                  onClick={openProjectionWindow}
                  className="text-xs text-[#e9c176] hover:underline bg-[#272a2c] border border-[#4e4639]/20 px-3 py-1 rounded-lg font-bold"
                >
                  Open Projection Window ↗
                </button>
              </div>
            </div>
          </div>
        )}

        {showSettings && (
          <div className="bg-[#191c1e] border-b border-[#4e4639]/10 px-6 py-4 shrink-0">
            <form onSubmit={handleSaveApiKeys} className="max-w-2xl space-y-3">
              <p className="text-[10px] font-bold text-[#d1c5b4] uppercase tracking-widest">Update API Keys</p>
              {!anthropicKey && (
                <p className="text-amber-400 text-xs bg-amber-950/40 border border-amber-900/50 rounded-lg px-3 py-2">
                  No Anthropic key found — enter your key to enable verse detection.
                </p>
              )}
              <div className="flex gap-3 flex-wrap">
                <div className="flex-1 min-w-[200px]">
                  <label className="block text-[#9a8f80] text-xs mb-1">
                    Anthropic key {anthropicKey && <span className="text-green-500">✓ saved</span>}
                  </label>
                  <input
                    type="password" value={settingsAnthKey} onChange={e => setSettingsAnthKey(e.target.value)}
                    placeholder={anthropicKey ? 'sk-ant-… (leave blank to keep)' : 'sk-ant-api03-…'}
                    autoComplete="off"
                    className="w-full bg-[#272a2c] border border-[#4e4639]/30 rounded-lg px-3 py-2 text-sm text-[#e0e3e5] placeholder-[#9a8f80]/50 focus:outline-none focus:border-[#e9c176]/50"
                  />
                </div>
                <div className="flex-1 min-w-[200px]">
                  <label className="block text-[#9a8f80] text-xs mb-1">API.Bible key</label>
                  <input
                    type="password" value={settingsBibleKey} onChange={e => setSettingsBibleKey(e.target.value)}
                    placeholder="optional"
                    autoComplete="off"
                    className="w-full bg-[#272a2c] border border-[#4e4639]/30 rounded-lg px-3 py-2 text-sm text-[#e0e3e5] placeholder-[#9a8f80]/50 focus:outline-none focus:border-[#e9c176]/50"
                  />
                </div>
                <button
                  type="submit"
                  disabled={settingsSaving || (!settingsAnthKey.trim() && !settingsBibleKey.trim())}
                  className="self-end bg-[#e9c176] hover:bg-[#d4af37] disabled:opacity-40 text-[#412d00] font-bold px-4 py-2 rounded-lg text-sm transition-colors shrink-0"
                >
                  {settingsSaving ? 'Saving…' : settingsSaved ? '✓ Saved' : 'Save'}
                </button>
              </div>
              <p className="text-[#9a8f80]/60 text-xs">Saving reloads the page to apply the new key.</p>
            </form>
          </div>
        )}

        {toast && (
          <div className="bg-emerald-950 border-b border-emerald-900 px-6 py-2 shrink-0">
            <p className="text-emerald-300 text-sm">{toast}</p>
          </div>
        )}
        {error && (
          <div className="bg-red-950 border-b border-red-900 px-6 py-2 flex items-center justify-between gap-4 shrink-0">
            <p className="text-red-300 text-sm">{error}</p>
            <button onClick={() => setError(null)} className="text-red-600 hover:text-red-400 text-xl leading-none">×</button>
          </div>
        )}

        {/* ── Multi-pane Content ──────────────────────────── */}
        <div className="flex-1 flex overflow-hidden p-4 lg:p-6 gap-4 lg:gap-6">

          {/* ── Left Column ──────────────────────────────── */}
          <div className="flex-1 flex flex-col gap-4 lg:gap-6 min-w-0">

            {/* ── Live Preview Pane ──────────────────────── */}
            <section
              className="flex-1 relative rounded-xl overflow-hidden group sacred-glow"
              style={{ background: 'radial-gradient(ellipse at 50% 30%, #1c2025 0%, #0b0f10 100%)' }}
            >
              {/* Gradient overlay */}
              <div className="absolute inset-0 bg-gradient-to-t from-[#101415] via-transparent to-transparent opacity-60 pointer-events-none" />

              {/* Verse content */}
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-8 lg:px-16">
                {isLoadingVerse ? (
                  <p className="text-[#e9c176] text-sm animate-pulse uppercase tracking-widest">Loading verse…</p>
                ) : currentVerse ? (
                  <div className="animate-fade-in max-w-2xl w-full">
                    <p className="font-inter text-[11px] font-bold text-[#e9c176] tracking-[0.2em] mb-3 uppercase opacity-80">
                      {currentVerse.reference}
                    </p>
                    {currentVerse.verses && currentVerse.verses.length > 1 ? (
                      <div className="font-playfair text-2xl lg:text-3xl text-[#e9c176] leading-snug space-y-2">
                        {currentVerse.verses.map(v => (
                          <p key={v.verseNumber}>
                            <sup className="font-inter opacity-50 mr-1" style={{ fontSize: '0.5em' }}>{v.verseNumber}</sup>
                            {v.text}
                          </p>
                        ))}
                      </div>
                    ) : (
                      <h2 className="font-playfair text-3xl lg:text-5xl text-[#e9c176] leading-tight">
                        "{currentVerse.text}"
                      </h2>
                    )}
                    <p className="font-inter text-[10px] text-[#d1c5b4]/40 mt-4 uppercase tracking-widest">
                      {currentVerse.translationName}
                    </p>
                  </div>
                ) : (
                  <div className="text-center pointer-events-none">
                    <h2 className="font-playfair text-3xl lg:text-4xl text-[#e9c176] opacity-10">
                      {isListening ? 'Listening for scripture…' : 'Awaiting verse'}
                    </h2>
                  </div>
                )}
              </div>

              {/* Voice Engine Active indicator */}
              <div className={`absolute bottom-6 left-1/2 -translate-x-1/2 flex items-center space-x-3 bg-[#0b0f10]/80 backdrop-blur-md px-4 py-2 rounded-full border border-[#e9c176]/20 transition-opacity pointer-events-none ${isListening ? 'opacity-100' : 'opacity-0'}`}>
                <div className={`waveform-container ${isListening ? 'active' : ''}`} style={{ display: 'flex' }}>
                  <div className="voice-bar" style={{ height: 10 }} />
                  <div className="voice-bar" style={{ height: 14 }} />
                  <div className="voice-bar" style={{ height:  8 }} />
                  <div className="voice-bar" style={{ height: 12 }} />
                  <div className="voice-bar" style={{ height: 10 }} />
                </div>
                <span className="font-inter text-[10px] font-bold text-[#e9c176] tracking-widest uppercase">
                  Voice Engine Active
                </span>
              </div>

              {/* HUD — top right */}
              <div className="absolute top-4 right-4 flex space-x-2 pointer-events-none">
                <span className="bg-[#272a2c]/80 backdrop-blur px-3 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider text-[#d1c5b4]">
                  {selectedTranslation.abbreviation}
                </span>
                {isProjecting && (
                  <span className="bg-[#e9c176]/20 backdrop-blur px-3 py-1 rounded-md text-[10px] font-bold text-[#e9c176] border border-[#e9c176]/20 uppercase tracking-wider">
                    LIVE
                  </span>
                )}
              </div>

              {/* Hover controls — bottom */}
              <div className="absolute bottom-4 left-4 right-4 flex justify-between items-center bg-[#272a2c]/50 backdrop-blur-sm p-3 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity">
                <div className="flex items-center space-x-3">
                  <button onClick={handlePrevVerse} disabled={!currentVerse} title="Previous verse"
                    className="text-[#e0e3e5] disabled:opacity-30 hover:text-[#e9c176] transition-colors">
                    <span className="material-symbols-outlined text-lg">skip_previous</span>
                  </button>
                  <button onClick={handleNextVerse} disabled={!currentVerse} title="Next verse"
                    className="text-[#e0e3e5] disabled:opacity-30 hover:text-[#e9c176] transition-colors">
                    <span className="material-symbols-outlined text-lg">skip_next</span>
                  </button>
                  <button onClick={clearDisplay} disabled={!currentVerse} title="Clear screen"
                    className="text-[#e0e3e5] disabled:opacity-30 hover:text-red-400 transition-colors">
                    <span className="material-symbols-outlined text-lg">stop_circle</span>
                  </button>
                </div>
                <button onClick={openProjectionWindow} title="Open full-screen projection"
                  className="text-[#e9c176] hover:brightness-110 transition-opacity">
                  <span className="material-symbols-outlined text-lg">open_in_new</span>
                </button>
              </div>
            </section>

            {/* ── Verse Controller Pane ──────────────────── */}
            <section
              className="bg-[#1d2022] rounded-xl border border-[#4e4639]/10 flex flex-col shrink-0 transition-all duration-200 overflow-hidden"
              style={{ height: showInputBar ? '288px' : '192px' }}
            >
              <div className="flex justify-between items-center px-5 lg:px-6 pt-5 pb-3 shrink-0">
                <h3 className="font-inter text-[10px] font-bold uppercase tracking-widest text-[#d1c5b4] opacity-80">
                  VERSE CONTROLLER
                </h3>
                <select
                  value={selectedTranslation.id}
                  onChange={e => { const t = translations.find(t => t.id === e.target.value); if (t) setSelectedTranslation(t); }}
                  className="bg-[#272a2c] border border-[#4e4639]/20 text-[#d1c5b4] text-[10px] rounded-lg px-2 py-1 focus:outline-none focus:border-[#e9c176]/50 lg:hidden"
                >
                  {translations.map(t => <option key={t.id} value={t.id}>{t.abbreviation}</option>)}
                </select>
              </div>

              {/* Slide-in input bar */}
              {showInputBar && (
                <form onSubmit={handleManualSubmit} className="flex gap-2 px-5 lg:px-6 pb-3 shrink-0">
                  <input
                    type="text"
                    value={manualInput}
                    onChange={e => setManualInput(e.target.value)}
                    placeholder="John 3:16 · 'next verse' · 'switch to KJV'…"
                    className="flex-1 bg-[#272a2c] border border-[#4e4639]/30 rounded-lg px-3 py-2 text-sm text-[#e0e3e5] placeholder-[#9a8f80]/40 focus:outline-none focus:border-[#e9c176]/50"
                    autoFocus
                  />
                  <button type="submit" disabled={isManualLoading || !manualInput.trim()}
                    className="px-4 py-2 rounded-lg text-sm font-bold text-[#412d00] bg-[#e9c176] disabled:opacity-40 hover:brightness-105 transition-all shrink-0">
                    {isManualLoading ? '…' : 'Go'}
                  </button>
                  <button type="button" onClick={() => { setShowInputBar(false); setManualInput(''); }}
                    className="px-3 py-2 rounded-lg text-[#9a8f80] hover:text-[#d1c5b4] bg-[#272a2c] transition-colors text-sm">
                    ×
                  </button>
                </form>
              )}

              {/* Buttons */}
              <div className="flex-1 flex gap-3 lg:gap-4 px-5 lg:px-6 pb-5 lg:pb-6 min-h-0">
                {/* NEXT VERSE */}
                <button
                  onClick={handleNextVerse}
                  disabled={!currentVerse}
                  className="flex-1 bg-[#e9c176] text-[#412d00] rounded-xl flex flex-col items-center justify-center active:scale-[0.97] transition-all hover:brightness-105 active-gold-glow disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <span className="material-symbols-outlined text-3xl mb-1">skip_next</span>
                  <span className="font-inter text-[10px] font-bold uppercase tracking-widest">NEXT VERSE</span>
                  {currentVerse && (
                    <span className="font-inter text-[9px] mt-0.5 opacity-60">
                      {currentVerse.book} {currentVerse.chapter}:{currentVerse.verseStart + 1}
                    </span>
                  )}
                </button>

                {/* 6-button grid */}
                <div className="flex-1 grid grid-cols-3 gap-2">

                  {/* Edit Slide — toggles input bar */}
                  <button
                    onClick={() => setShowInputBar(p => !p)}
                    className={`rounded-xl flex flex-col items-center justify-center transition-colors border text-xs ${showInputBar ? 'bg-[#e9c176]/10 border-[#e9c176]/30 text-[#e9c176]' : 'bg-[#272a2c] hover:bg-[#323537] text-[#e0e3e5] border-[#4e4639]/10'}`}
                  >
                    <span className={`material-symbols-outlined mb-1 text-lg ${showInputBar ? '' : 'text-[#e9c176]'}`}>edit</span>
                    <span className="font-semibold">Edit Slide</span>
                  </button>

                  {/* Prev Verse */}
                  <button
                    onClick={handlePrevVerse}
                    disabled={!currentVerse}
                    className="bg-[#272a2c] hover:bg-[#323537] text-[#e0e3e5] rounded-xl flex flex-col items-center justify-center transition-colors border border-[#4e4639]/10 disabled:opacity-40 text-xs"
                  >
                    <span className="material-symbols-outlined mb-1 text-lg">skip_previous</span>
                    <span className="font-semibold">Prev Verse</span>
                  </button>

                  {/* Voice Input */}
                  <button
                    onClick={isListening ? stopListening : startListening}
                    className={`rounded-xl flex flex-col items-center justify-center transition-colors border overflow-hidden text-xs ${isListening ? 'bg-[#e9c176]/10 border-[#e9c176]/30' : 'bg-[#272a2c] hover:bg-[#323537] text-[#e0e3e5] border-[#4e4639]/10'}`}
                  >
                    {isListening ? (
                      <div className="waveform-container active flex mb-1" style={{ height: 20 }}>
                        {[30, 50, 70, 50, 30].map((h, i) => (
                          <div key={i} className="voice-bar" style={{ height: h + '%' }} />
                        ))}
                      </div>
                    ) : (
                      <span className="material-symbols-outlined mb-1 text-lg text-[#e9c176]">mic</span>
                    )}
                    <span className={`font-semibold ${isListening ? 'text-[#e9c176]' : ''}`}>
                      {isListening ? 'Listening…' : 'Voice Input'}
                    </span>
                  </button>

                  {/* Clear */}
                  <button
                    onClick={clearDisplay}
                    disabled={!currentVerse}
                    className="bg-[#272a2c] hover:bg-[#323537] text-[#e0e3e5] rounded-xl flex flex-col items-center justify-center transition-colors border border-[#4e4639]/10 disabled:opacity-40 text-xs"
                  >
                    <span className="material-symbols-outlined mb-1 text-lg">stop_circle</span>
                    <span className="font-semibold">Clear</span>
                  </button>

                  {/* Share */}
                  <button
                    onClick={() => setShowCongLink(p => !p)}
                    className={`rounded-xl flex flex-col items-center justify-center transition-colors border text-xs ${showCongLink ? 'bg-[#e9c176]/10 border-[#e9c176]/30 text-[#e9c176]' : 'bg-[#272a2c] hover:bg-[#323537] text-[#e0e3e5] border-[#4e4639]/10'}`}
                  >
                    <span className={`material-symbols-outlined mb-1 text-lg ${showCongLink ? '' : 'text-[#b7c8e1]'}`}>share</span>
                    <span className="font-semibold">Share</span>
                  </button>

                  {/* Export */}
                  <button
                    onClick={() => exportSessionText(session)}
                    disabled={!session.length}
                    className="bg-[#272a2c] hover:bg-[#323537] text-[#e0e3e5] rounded-xl flex flex-col items-center justify-center transition-colors border border-[#4e4639]/10 disabled:opacity-40 text-xs"
                  >
                    <span className="material-symbols-outlined mb-1 text-lg">download</span>
                    <span className="font-semibold">Export</span>
                  </button>
                </div>
              </div>
            </section>
          </div>

          {/* ── Right Column: Queue Sidebar ──────────────── */}
          <aside className="w-72 lg:w-80 flex-col bg-[#1d2022] rounded-xl border border-[#4e4639]/10 overflow-hidden shrink-0 hidden sm:flex">

            {/* Sidebar tab bar */}
            <div className="border-b border-[#4e4639]/10 bg-[#272a2c]/50 shrink-0">
              <div className="flex">
                {SIDEBAR_TABS.map(t => (
                  <button key={t.key} onClick={() => setSidebarTab(t.key)}
                    className={`flex-1 py-3 text-[9px] font-bold uppercase tracking-widest transition-colors border-b-2 relative ${sidebarTab === t.key ? 'text-[#e9c176] border-[#e9c176]' : 'text-[#d1c5b4] hover:text-[#e9c176] border-transparent'}`}
                  >
                    {t.label}
                    {t.key === 'crossrefs' && crossRefs.length > 0 && (
                      <span className="absolute -top-0.5 right-1 bg-[#e9c176]/20 text-[#e9c176] text-[8px] rounded-full px-1 leading-tight">
                        {crossRefs.length}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>

            {/* Sidebar body — Schedule gets its own flex container; others scroll */}
            {sidebarTab === 'schedule' ? (
              <div className="flex-1 overflow-hidden p-4">
                <SchedulePanel
                  onLoadVerse={ref => { loadAndDisplayVerse(ref); setSidebarTab('queue'); }}
                  onBroadcast={broadcast}
                  colors={colors}
                />
              </div>
            ) : (
            <div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-4">

              {/* ── Queue tab ────────────────────────────── */}
              {sidebarTab === 'queue' && (
                <>
                  {currentVerse && (
                    <div className="opacity-50 pointer-events-none scale-[0.97] origin-left">
                      <p className="font-inter text-[10px] font-bold text-[#e9c176] mb-2 uppercase tracking-widest">
                        Now Showing
                      </p>
                      <div className="bg-[#e9c176]/5 border border-[#e9c176]/20 rounded-lg p-3">
                        <p className="font-inter text-xs font-bold text-[#e9c176]">{currentVerse.reference}</p>
                        <p className="font-inter text-[10px] line-clamp-1 text-[#d1c5b4]/70 mt-0.5">{currentVerse.text}</p>
                      </div>
                    </div>
                  )}

                  <div className="space-y-2">
                    <p className="font-inter text-[10px] font-bold text-[#d1c5b4]/50 uppercase tracking-widest">
                      {session.length > 0 ? 'Session History' : 'No verses yet — start listening'}
                    </p>
                    {[...session].reverse().slice(0, 15).map((v, i) => (
                      <div key={i}
                        className="group cursor-pointer bg-[#191c1e] border border-[#4e4639]/10 hover:border-[#e9c176]/30 rounded-lg p-3 transition-all hover:translate-x-0.5"
                      >
                        <div className="flex justify-between items-start mb-1">
                          <span className="font-inter text-xs font-bold text-[#e0e3e5]">{v.reference}</span>
                          <span className="font-inter text-[9px] text-[#d1c5b4]/50 shrink-0 ml-2">
                            {new Date(v.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        <p className="font-inter text-[11px] text-[#d1c5b4]/70 line-clamp-2 italic">"{v.text}"</p>
                        <div className="mt-2 flex space-x-3 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button
                            onClick={() => {
                              setCurrentVerse(v);
                              broadcastRef.current?.postMessage({ type: 'verse', verse: v });
                            }}
                            className="font-inter text-[10px] font-bold text-[#e9c176] hover:underline uppercase tracking-wider"
                          >
                            Project Now
                          </button>
                          <button
                            onClick={() => setSession(prev => prev.filter((_, j) => j !== session.length - 1 - i))}
                            className="font-inter text-[10px] font-bold text-[#d1c5b4]/60 hover:underline uppercase tracking-wider"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    ))}
                    {session.length > 15 && (
                      <p className="font-inter text-[10px] text-center text-[#9a8f80]/60">
                        +{session.length - 15} older verses
                      </p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-[#4e4639]/10">
                    <p className="font-inter text-[10px] font-bold text-[#d1c5b4]/50 uppercase tracking-widest mb-3">
                      Hymns / Songs
                    </p>
                    <Link to="/songs"
                      className="flex items-center gap-2 bg-[#323537]/30 border border-dashed border-[#4e4639]/30 rounded-lg p-3 text-[#d1c5b4] hover:text-[#e9c176] hover:border-[#e9c176]/30 transition-colors"
                    >
                      <span className="material-symbols-outlined text-sm">queue_music</span>
                      <span className="font-inter text-xs italic">Open Song Lyrics</span>
                    </Link>
                  </div>
                </>
              )}

              {/* ── Cross-refs tab ────────────────────────── */}
              {sidebarTab === 'crossrefs' && (
                isLoadingXRefs ? (
                  <p className="text-center py-10 text-[#d1c5b4]/50 text-sm animate-pulse">
                    Generating cross-references…
                  </p>
                ) : crossRefs.length === 0 ? (
                  <p className="text-center py-10 text-[#d1c5b4]/30 text-sm italic">
                    Load a verse to see cross-references.
                  </p>
                ) : (
                  <CrossReferencePanel crossRefs={crossRefs} onSelectRef={handleSelectCrossRef} />
                )
              )}

              {/* ── Transcript tab ────────────────────────── */}
              {sidebarTab === 'transcript' && (
                <>
                  <div className="flex items-center justify-between">
                    <p className="font-inter text-[10px] font-bold text-[#d1c5b4]/50 uppercase tracking-widest">
                      Live Transcript
                    </p>
                    <button
                      onClick={() => { transcriptChunksRef.current = []; setLiveTranscript(''); }}
                      className="font-inter text-[10px] text-[#d1c5b4]/50 hover:text-red-400 transition-colors"
                    >
                      Clear
                    </button>
                  </div>
                  <div className="bg-[#191c1e] border border-[#4e4639]/10 rounded-xl p-3 min-h-[150px]">
                    {liveTranscript
                      ? <p className="text-[#d1c5b4] text-xs leading-relaxed whitespace-pre-wrap font-serif">{liveTranscript}</p>
                      : <p className="text-[#9a8f80]/40 text-xs italic">Transcript appears here while listening…</p>
                    }
                  </div>
                </>
              )}
            </div>
            )} {/* end schedule conditional */}

            {/* Stats footer */}
            <div className="p-4 bg-[#272a2c]/50 border-t border-[#4e4639]/10 shrink-0">
              <div className="flex justify-between font-inter text-[10px] font-bold text-[#d1c5b4]/70 uppercase tracking-widest mb-1.5">
                <span>Session Verses</span>
                <span>{session.length}</span>
              </div>
              <div className="w-full h-1 bg-[#4e4639]/20 rounded-full">
                <div
                  className="h-full bg-[#b7c8e1] rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(100, (session.length / 20) * 100)}%` }}
                />
              </div>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
