import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { fetchVerseContent, loadTranslationList, formatReference, findLastVerse, buildTranscriptContext, buildPassageContext } from '../lib/bibleApi';
import { claudeDetectReferences, claudeGenerateCrossRefs } from '../lib/claudeApi';
import { CHAPTER_COUNTS, CONFIDENCE_THRESHOLD, FREE_TRANSLATIONS, MAX_CONTEXT_PASSAGES, TRANSCRIPT_WINDOW_MS, CHUNK_WORD_LIMIT, CHUNK_SILENCE_MS } from '../lib/constants';
import { createSpeechProvider, parseScriptureReferences, createShemaVoiceEngine, getLocalVoiceSettings, saveLocalVoiceSettings, createSpeechSessionId, claimSpeechSession, releaseSpeechSession } from '../lib/voiceEngine';
import { getSchedule } from '../lib/scheduleDb';
import SchedulePanel from '../components/SchedulePanel';
import WorkspaceSwitcher from '../components/WorkspaceSwitcher';
import { createPresentationChannel, presentationEnvelope, presentationWorkspaceId } from '../lib/presentationSession';
import AudienceFullscreen from '../components/AudienceFullscreen';

function VoiceMark() {
  return <img src="/branding/shema-logo.png" alt="Shema" className="h-9 w-auto max-w-[150px] object-contain object-left" />;
}

function Glyph({ children }) {
  return <span className="w-5 shrink-0 text-center text-[15px] leading-none" aria-hidden="true">{children}</span>;
}

function serviceTimestamp(service) {
  const value = service?.scheduled_start;
  if (!value) return Number.POSITIVE_INFINITY;
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? timestamp : Number.POSITIVE_INFINITY;
}

function serviceIsHistory(service) {
  return ['completed', 'cancelled', 'missed'].includes(String(service?.status || '').toLowerCase());
}

function serviceIsEligibleUpcoming(service, now = Date.now()) {
  const status = String(service?.status || '').toLowerCase();
  if (['draft', 'completed', 'cancelled', 'missed'].includes(status)) return false;
  if (status === 'in_progress') return true;
  const timestamp = serviceTimestamp(service);
  return Number.isFinite(timestamp) && timestamp >= now;
}

function formatServiceTime(service, fallbackTimezone) {
  if (!service?.scheduled_start) return '';
  try {
    return new Intl.DateTimeFormat([], { dateStyle: 'medium', timeStyle: 'short', timeZone: service.timezone || fallbackTimezone || undefined }).format(new Date(service.scheduled_start));
  } catch {
    return new Date(service.scheduled_start).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  }
}

function NavItem({ href, label, icon, active, onClick }) {
  return (
    <Link
      to={href}
      onClick={onClick}
      className={`flex items-center gap-3 rounded-lg px-4 py-3 text-sm transition ${active ? 'bg-[#83D3E7] font-semibold text-[#14202A]' : 'text-[#A5B0BF] hover:bg-[#252D38] hover:text-white'}`}
    >
      <Glyph>{icon}</Glyph>
      <span>{label}</span>
    </Link>
  );
}

function PreviewCard({ live = false, item, onSend }) {
  const title = item?.title || item?.reference || item?.songTitle || (live ? 'Audience standby' : 'Ready for an item');
  const body = item?.body || item?.text || (item?.type === 'song' ? item.songTitle : live ? 'The audience screen is waiting for the next item.' : 'Use Listen, Add Scripture, or the search box to prepare content.');
  return (
    <section className="min-w-0 rounded-xl border border-[#354253] bg-[#202833] p-3 shadow-[0_12px_30px_rgba(0,0,0,.18)]">
      <div className="mb-3 flex items-center justify-between gap-3 px-1">
        <div className="flex min-w-0 items-center gap-2 text-sm text-[#CBD4DF]">
          <span className="text-[#B5C2D1]">{live ? '◉' : '▣'}</span>
          <span className="truncate">{live ? 'Live Output (Audience View)' : 'Editor Preview'}</span>
        </div>
        {live ? <span className="rounded-md border border-emerald-400/70 px-2 py-1 text-[10px] font-semibold uppercase tracking-widest text-emerald-300">Live</span> : <button onClick={onSend} disabled={!item} className="rounded-lg bg-[#83D3E7] px-3 py-2 text-xs font-semibold text-[#14202A] disabled:cursor-not-allowed disabled:opacity-40">Send to Live</button>}
      </div>
      <div className="relative flex min-h-[250px] items-center justify-center overflow-hidden rounded-lg border border-[#405166] bg-[#203D59] px-8 py-10 text-center">
        {item ? (
          <div className="relative z-10 max-w-md">
            <p className="mb-5 text-xs uppercase tracking-[.18em] text-[#B9D8E7]">{title}</p>
            <p className="font-sans text-xl font-medium leading-relaxed text-white drop-shadow-md">{body}</p>
          </div>
        ) : (
          <div className="relative z-10 max-w-xs">
            <span className="text-3xl text-[#65B6D0]/70">✦</span>
            <p className="mt-3 text-xs uppercase tracking-[.22em] text-[#6F9DB6]">Bible display</p>
            <p className="mt-2 font-sans text-xs text-[#91A7B9]">{live ? 'The audience screen is waiting for the next item.' : 'Use Listen, Add Scripture, or the search box to prepare content.'}</p>
          </div>
        )}
        <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-[#122B42]/80 to-transparent" />
      </div>
      <div className="mt-3 flex items-center justify-between gap-3 rounded-lg bg-[#293541] px-3 py-2 text-[11px] text-[#B8C5D1]">
        <span className="truncate">{item ? 'Ready for presentation' : 'Nothing queued'}</span>
        <span className="shrink-0 text-[#80D2E5]">{live ? 'Audience view' : 'Next item'}</span>
      </div>
    </section>
  );
}

function FeatureCard({ icon, accent, title, description, action, onClick }) {
  return (
    <section className="flex min-h-[178px] flex-col rounded-xl border border-[#303B4B] bg-[#1B212B] p-5 transition hover:border-[#536375]">
      <div className="flex items-start justify-between gap-4">
        <span className="text-4xl leading-none" style={{ color: accent }}>{icon}</span>
        <span className="text-2xl text-[#BBC5D0]">→</span>
      </div>
      <h3 className="mt-4 font-sans text-base font-semibold text-[#F1F4F7]">{title}</h3>
      <p className="mt-2 flex-1 font-sans text-xs leading-5 text-[#9CA9B8]">{description}</p>
      <button onClick={onClick} className="mt-4 rounded-lg border border-[#303B4B] bg-[#242B35] px-3 py-2 font-sans text-xs text-[#D7DEE6] hover:border-[#5A6A7D] hover:bg-[#2B3440]">{action}</button>
    </section>
  );
}

export default function VoiceDashboardPage() {
  const navigate = useNavigate();
  const { profile, church, branch, activeWorkspace, workspaces = [], workspaceLoading, switchWorkspace, signOut, isLocalMode } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [recognitionSettingsOpen, setRecognitionSettingsOpen] = useState(false);
  const [showSchedule, setShowSchedule] = useState(false);
  const [search, setSearch] = useState('');
  const [services, setServices] = useState([]);
  const [serviceHistory, setServiceHistory] = useState([]);
  const [workspaceError, setWorkspaceError] = useState('');
  const [churchManagementStatus, setChurchManagementStatus] = useState('active');
  const [launcherOpen, setLauncherOpen] = useState(false);
  const [audienceFullscreenOpen, setAudienceFullscreenOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [currentVerse, setCurrentVerse] = useState(null);
  const [liveVerse, setLiveVerse] = useState(null);
  const [translations, setTranslations] = useState(FREE_TRANSLATIONS);
  const [selectedTranslation, setSelectedTranslation] = useState(FREE_TRANSLATIONS[0]);
  const [presentationMode, setPresentationMode] = useState(() => getLocalVoiceSettings().presentationMode || 'manual');
  const [presentationThemes, setPresentationThemes] = useState([]);
  const [activeTheme, setActiveTheme] = useState(null);
  const [crossRefs, setCrossRefs] = useState([]);
  const [isLoadingXRefs, setIsLoadingXRefs] = useState(false);
  const [disambiguation, setDisambiguation] = useState([]);
  const [isProcessingNLP, setIsProcessingNLP] = useState(false);
  const [microphones, setMicrophones] = useState([]);
  const [selectedMicrophone, setSelectedMicrophone] = useState(() => getLocalVoiceSettings().microphoneId || 'default');
  const [recognitionLanguage, setRecognitionLanguage] = useState(() => getLocalVoiceSettings().language || 'en-US');
  const [recognitionHardware, setRecognitionHardware] = useState(() => getLocalVoiceSettings().hardware || 'auto');
  const [fallbackPreference, setFallbackPreference] = useState(() => getLocalVoiceSettings().fallbackPreference || 'browser');
  const [micLevel, setMicLevel] = useState(0);
  const [micTestActive, setMicTestActive] = useState(false);
  const [projectionFontSize, setProjectionFontSize] = useState(3);
  const [isProjecting, setIsProjecting] = useState(false);
  const [loadingVerse, setLoadingVerse] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [recognitionProvider, setRecognitionProvider] = useState(() => getLocalVoiceSettings().provider || 'automatic');
  const [localVoiceModel, setLocalVoiceModel] = useState(() => getLocalVoiceSettings().model || 'base');
  const [localVoskModel, setLocalVoskModel] = useState(() => getLocalVoiceSettings().voskModel || 'smallEnglish');
  const [recognitionProfile, setRecognitionProfile] = useState(() => getLocalVoiceSettings().voskProfile || 'natural');
  const [activeRecognitionProvider, setActiveRecognitionProvider] = useState(null);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [session, setSession] = useState([]);
  const recognitionRef = useRef(null);
  const recognitionSessionIdRef = useRef(null);
  const transcriptChunksRef = useRef([]);
  const passageContextRef = useRef([]);
  const processingLockRef = useRef(false);
  const chunkBufferRef = useRef('');
  const interimTranscriptRef = useRef('');
  const interimTimerRef = useRef(null);
  const chunkTimerRef = useRef(null);
  const lastReferenceRef = useRef('');
  const microphoneStreamRef = useRef(null);
  const analyserRef = useRef(null);
  const audioContextRef = useRef(null);
  const micFrameRef = useRef(null);
  const listeningIntentRef = useRef(false);
  const recognitionWatchdogRef = useRef(null);
  const recognitionRestartRef = useRef(null);
  const projectionWindowRef = useRef(null);
  const projectionCheckRef = useRef(null);
  const broadcastRef = useRef(null);
  const presentationSessionIdRef = useRef('ad-hoc');
  const presentationRevisionRef = useRef(0);
  const voiceEngineRef = useRef(null);
  if (!voiceEngineRef.current) voiceEngineRef.current = createShemaVoiceEngine({ availableTranslations: FREE_TRANSLATIONS.map((item) => item.id || item.name || item) });

  useEffect(() => {
    voiceEngineRef.current.resetContext();
  }, [activeWorkspace?.id]);

  useEffect(() => {
    voiceEngineRef.current.setTranslation(selectedTranslation?.id || 'KJV');
  }, [selectedTranslation?.id]);

  useEffect(() => {
    let mounted = true;
    if (isLocalMode) {
      const localServices = getSchedule();
      setServices(localServices.slice(0, 5));
      setServiceHistory(localServices.filter(serviceIsHistory).slice(0, 5));
      return () => { mounted = false; };
    }
    Promise.all([
      supabase.voiceServices.upcoming(),
      supabase.voiceServices.list({ page: 1, page_size: 5, status: 'completed,cancelled,missed' }),
    ]).then(([upcomingResult, historyResult]) => {
      if (!mounted) return;
      setServices(upcomingResult.error || !upcomingResult.data ? [] : [upcomingResult.data]);
      setServiceHistory(historyResult.error ? [] : (historyResult.data?.data || []));
    });
    return () => { mounted = false; };
  }, [activeWorkspace?.id, isLocalMode]);

  useEffect(() => {
    let cancelled = false;
    if (isLocalMode || activeWorkspace?.type !== 'personal_voice') {
      setChurchManagementStatus('active');
      return undefined;
    }
    supabase.onboarding.current().then(({ data }) => {
      if (cancelled) return;
      if (!data?.selected_products?.church_management) setChurchManagementStatus('not_activated');
      else if (data.configuration?.church?.status === 'complete' || data.configuration?.organisation?.status === 'complete') setChurchManagementStatus('active');
      else setChurchManagementStatus('setup_incomplete');
    });
    return () => { cancelled = true; };
  }, [activeWorkspace?.id, isLocalMode]);

  useEffect(() => {
    loadTranslationList(church?.apibible_key).then((list) => {
      setTranslations(list);
      if (church?.default_translation) {
        const preferredId = getLocalVoiceSettings().translationId || church.default_translation;
        const preferred = list.find((translation) => translation.id === preferredId);
        if (preferred) setSelectedTranslation(preferred);
      }
    });
  }, [church?.apibible_key, church?.default_translation]);

  useEffect(() => {
    let cancelled = false;
    if (isLocalMode) { setPresentationThemes([]); setActiveTheme(null); return undefined; }
    supabase.voiceThemes.list().then((result) => {
      if (cancelled || result.error) return;
      const list = result.data || [];
      setPresentationThemes(list);
      const preferredThemeId = getLocalVoiceSettings().themeId;
      setActiveTheme(list.find((item) => item.id === preferredThemeId) || list.find((item) => item.is_default) || list[0] || null);
    });
    return () => { cancelled = true; };
  }, [activeWorkspace?.id, isLocalMode]);

  useEffect(() => {
    let cancelled = false;
    async function loadMicrophones() {
      if (!navigator.mediaDevices?.enumerateDevices) return;
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        if (!cancelled) setMicrophones(devices.filter((device) => device.kind === 'audioinput'));
      } catch {
        if (!cancelled) setMicrophones([]);
      }
    }
    loadMicrophones();
    navigator.mediaDevices?.addEventListener?.('devicechange', loadMicrophones);
    return () => {
      cancelled = true;
      navigator.mediaDevices?.removeEventListener?.('devicechange', loadMicrophones);
    };
  }, []);

  useEffect(() => {
    const workspaceId = presentationWorkspaceId(activeWorkspace, church?.id || 'local');
    broadcastRef.current = createPresentationChannel(workspaceId, presentationSessionIdRef.current);
    if (broadcastRef.current) {
      broadcastRef.current.onmessage = ({ data }) => {
        const payload = data?.payload || data;
        if (!data?.workspace_id || data.workspace_id !== workspaceId) return;
        if (Number(data.state_revision || 0) < presentationRevisionRef.current) return;
        presentationRevisionRef.current = Number(data.state_revision || presentationRevisionRef.current);
        if (payload?.type === 'verse' && payload.verse) setLiveVerse(payload.verse);
        if (payload?.type === 'clear') setLiveVerse(null);
        if (payload?.type === 'theme' && payload.theme) setActiveTheme(payload.theme);
      };
    }
    return () => {
      broadcastRef.current?.close();
      listeningIntentRef.current = false;
      recognitionRef.current?.stop?.();
      if (recognitionSessionIdRef.current) releaseSpeechSession(recognitionSessionIdRef.current, recognitionRef.current);
      recognitionRef.current = null;
      recognitionSessionIdRef.current = null;
      stopMicrophoneMeter();
      clearTimeout(chunkTimerRef.current);
      clearTimeout(interimTimerRef.current);
      clearTimeout(recognitionWatchdogRef.current);
      clearTimeout(recognitionRestartRef.current);
      clearInterval(projectionCheckRef.current);
    };
  }, [activeWorkspace?.id, church?.id]);

  useEffect(() => {
    let cancelled = false;
    if (isLocalMode || !presentationSessionIdRef.current || presentationSessionIdRef.current === 'ad-hoc' || !activeTheme) return undefined;
    supabase.voicePresentation.updateState(presentationSessionIdRef.current, { theme_id: activeTheme.id, theme: activeTheme }, presentationRevisionRef.current).then((result) => {
      if (cancelled || result.error) return;
      presentationRevisionRef.current = Number(result.data?.session?.state_revision || presentationRevisionRef.current + 1);
      broadcastPresentation({ type: 'theme', theme: activeTheme });
    });
    return () => { cancelled = true; };
  }, [activeTheme?.id, isLocalMode]);

  function broadcastPresentation(message) {
    const payload = message?.payload || message;
    const type = message?.type || payload?.type || 'state';
    broadcastRef.current?.postMessage(presentationEnvelope({
      workspaceId: presentationWorkspaceId(activeWorkspace, church?.id || 'local'),
      sessionId: presentationSessionIdRef.current,
      serviceId: payload?.service_id || null,
      type,
      revision: presentationRevisionRef.current,
      payload,
    }));
  }

  const anthropicKey = church?.anthropic_key || '';

  function resolveNavigation(action, verse) {
    if (!verse) return null;
    const { book, chapter, verseStart } = verse;
    if (action === 'nextVerse') return { book, chapter, verseStart: verseStart + 1 };
    if (action === 'prevVerse') return { book, chapter, verseStart: Math.max(1, verseStart - 1) };
    if (action === 'firstVerse') return { book, chapter, verseStart: 1 };
    if (action === 'nextChapter') return { book, chapter: chapter + 1, verseStart: 1 };
    if (action === 'prevChapter') return { book, chapter: Math.max(1, chapter - 1), verseStart: 1 };
    if (action === 'firstChapter') return { book, chapter: 1, verseStart: 1 };
    if (action === 'lastChapter') return { book, chapter: CHAPTER_COUNTS[book] || chapter, verseStart: 1 };
    return null;
  }

  async function publishToLive(verse) {
    setLiveVerse(verse);
    broadcastPresentation({ type: 'verse', verse });
    if (!isLocalMode) {
      const current = await supabase.voicePresentation.createSession({ mode: 'ad_hoc' });
      if (!current.error && current.data?.session?.id) {
        presentationSessionIdRef.current = current.data.session.id;
        presentationRevisionRef.current = Number(current.data.session.state_revision || 0);
        const updated = await supabase.voicePresentation.updateState(current.data.session.id, { preview: verse, live: verse, theme_id: activeTheme?.id || null, theme: activeTheme || null, output_status: 'live' }, presentationRevisionRef.current);
        if (!updated.error) presentationRevisionRef.current = Number(updated.data?.session?.state_revision || presentationRevisionRef.current + 1);
      }
    }
    if (church?.id && !isLocalMode) {
      const result = await supabase.from('live_sessions').upsert(
        { church_id: church.id, branch_id: branch?.id || null, verse_text: verse.text, verse_reference: verse.reference, translation_name: verse.translationName, verses: verse.verses, is_cleared: false, updated_at: new Date().toISOString() },
        { onConflict: 'church_id,branch_id' },
      );
      if (result.error) throw new Error(result.error.message);
    }
  }

  function openProjectionWindow() {
    const projectionId = church?.id || activeWorkspace?.id || 'local';
    const branchQuery = branch?.id ? `&branch=${encodeURIComponent(branch.id)}` : '';
    const url = `${window.location.origin}/projection/${encodeURIComponent(projectionId)}?workspace=${encodeURIComponent(presentationWorkspaceId(activeWorkspace, church?.id || 'local'))}&session=${encodeURIComponent(presentationSessionIdRef.current)}&fontSize=${projectionFontSize}${branchQuery}`;
    const projection = window.open(url, 'shema-projection', 'width=1920,height=1080,menubar=no,toolbar=no,location=no,status=no');
    if (!projection) {
      setNotice('The projection window was blocked. Allow pop-ups for this site and try again.');
      return;
    }
    projectionWindowRef.current = projection;
    setIsProjecting(true);
    clearInterval(projectionCheckRef.current);
    projectionCheckRef.current = setInterval(() => {
      if (!projectionWindowRef.current || projectionWindowRef.current.closed) {
        setIsProjecting(false);
        projectionWindowRef.current = null;
        clearInterval(projectionCheckRef.current);
      }
    }, 1000);
    if (activeTheme) setTimeout(() => broadcastPresentation({ type: 'theme', theme: activeTheme }), 700);
    if (liveVerse) setTimeout(() => broadcastPresentation({ type: 'verse', verse: liveVerse }), 900);
  }

  function exitAudienceFullscreen() {
    setAudienceFullscreenOpen(false);
    if (document.fullscreenElement) document.exitFullscreen?.().catch?.(() => {});
  }

  function generateCrossReferences(verse) {
    if (!anthropicKey) return;
    setIsLoadingXRefs(true);
    setCrossRefs([]);
    claudeGenerateCrossRefs(anthropicKey, verse.reference, verse.text)
      .then(async (result) => {
        const enriched = await Promise.allSettled((result.crossReferences || []).map(async (xref) => {
          const content = await fetchVerseContent(church?.apibible_key, selectedTranslation, xref.book, xref.chapter, xref.verseStart, xref.verseEnd);
          return { ...xref, text: content.text };
        }));
        setCrossRefs(enriched.filter((item) => item.status === 'fulfilled').map((item) => item.value));
      })
      .catch(() => setCrossRefs([]))
      .finally(() => setIsLoadingXRefs(false));
  }

  const loadVerse = useCallback(async (ref, { force = false, automatic = presentationMode === 'automatic' } = {}) => {
    const reference = ref.chapterOnly ? `${ref.book} ${ref.chapter}` : formatReference(ref);
    if (!force && lastReferenceRef.current === reference) {
      setNotice(`${reference} is already loaded.`);
      return currentVerse;
    }
    setLoadingVerse(true);
    setNotice('');
    try {
      const resolvedRef = ref.chapterOnly || ref.toEnd
        ? { ...ref, verseEnd: await findLastVerse(church?.apibible_key, selectedTranslation, ref.book, ref.chapter) }
        : ref;
      const content = await fetchVerseContent(church?.apibible_key, selectedTranslation, resolvedRef.book, resolvedRef.chapter, resolvedRef.verseStart, resolvedRef.verseEnd);
      const displayReference = ref.chapterOnly ? `${ref.book} ${ref.chapter}` : formatReference(resolvedRef);
      const verse = { ...resolvedRef, chapterOnly: Boolean(ref.chapterOnly), text: content.text, verses: content.verses || [], reference: displayReference, translationName: selectedTranslation.name, timestamp: Date.now() };
      lastReferenceRef.current = displayReference;
      setCurrentVerse(verse);
      setSession((items) => [...items, verse]);
      passageContextRef.current = [...passageContextRef.current, verse].slice(-MAX_CONTEXT_PASSAGES);
      generateCrossReferences(verse);
      if (automatic) await publishToLive(verse);
      return verse;
    } catch (error) {
      setNotice(`Could not load ${reference}: ${error.message}`);
      return null;
    } finally {
      setLoadingVerse(false);
    }
  }, [church?.apibible_key, selectedTranslation, presentationMode, currentVerse]);

  async function sendToLive() {
    if (!currentVerse) {
      setNotice('Load a scripture reference before sending it to the live screen.');
      return;
    }
    try {
      await publishToLive(currentVerse);
      setNotice(`${currentVerse.reference} is now ready on the live output.`);
    } catch (error) {
      setNotice(`Live screen update failed: ${error.message}`);
    }
  }

  async function handleQuickSearch(event) {
    event.preventDefault();
    const query = search.trim();
    if (!query) return;
    const references = parseScriptureReferences(query);
    if (references.length) {
      await loadVerse(references[0], { force: true });
      if (references.length > 1) setDisambiguation(references.slice(1));
      return;
    }
    if (anthropicKey) {
      processChunk(query);
      return;
    }
    setNotice('Enter an explicit reference such as John 3:16, or add the workspace AI key for phrase matching.');
  }

  function focusQuickSearch() {
    document.getElementById('voice-quick-search')?.focus();
  }

  function processChunk(chunk) {
    if (!chunk.trim() || processingLockRef.current) return;
    const detected = voiceEngineRef.current.detect(chunk);
    if (detected.type === 'scripture_reference' || detected.type === 'scripture_range' || detected.type === 'chapter_reference') {
      if (detected.requiresConfirmation || !detected.automaticPresentationEligible) {
        setDisambiguation([detected.reference]);
        setNotice(`Heard “${detected.canonicalReference}”. Confirm the reference before presenting it.`);
        return;
      }
      loadVerse(detected.reference);
      return;
    }
    if (detected.type === 'navigation_command' && detected.valid && detected.reference) {
      loadVerse(detected.reference, { force: true });
      return;
    }
    const references = parseScriptureReferences(chunk);
    if (references.length) {
      loadVerse(references[0]);
      if (references.length > 1) setDisambiguation(references.slice(1));
      return;
    }
    const navigation = [
      ['next chapter', 'nextChapter'], ['previous chapter', 'prevChapter'], ['next verse', 'nextVerse'], ['previous verse', 'prevVerse'], ['first verse', 'firstVerse'], ['first chapter', 'firstChapter'], ['last chapter', 'lastChapter'],
    ].find(([phrase]) => chunk.toLowerCase().includes(phrase));
    if (navigation) {
      const next = resolveNavigation(navigation[1], currentVerse);
      if (next) loadVerse(next, { force: true });
      else setNotice('Load a scripture before using next or previous commands.');
      return;
    }
    if (!anthropicKey) {
      setNotice(`Heard “${chunk.trim()}”. Use a full reference such as John 3:16 for offline lookup.`);
      return;
    }
    processingLockRef.current = true;
    setIsProcessingNLP(true);
    claudeDetectReferences(anthropicKey, buildTranscriptContext(transcriptChunksRef.current, TRANSCRIPT_WINDOW_MS), buildPassageContext(passageContextRef.current, MAX_CONTEXT_PASSAGES), chunk)
      .then((result) => {
        const candidates = (result.references || []).filter((ref) => ref.confidence >= 0.5);
        if (!candidates.length) {
          setNotice(`No scripture match found for “${chunk.trim()}”.`);
          return;
        }
        if (candidates.length > 1 || candidates[0].confidence < CONFIDENCE_THRESHOLD) {
          setDisambiguation(candidates);
          return;
        }
        return loadVerse(candidates[0]);
      })
      .catch((error) => setNotice(/401|invalid x-api-key|authentication_error/i.test(error.message)
        ? 'Anthropic rejected the saved key. Replace it with a valid sk-ant- key from the Anthropic Console.'
        : `Voice detection failed: ${error.message}`))
      .finally(() => { processingLockRef.current = false; setIsProcessingNLP(false); });
  }

  async function startMicrophoneMeter() {
    if (!navigator.mediaDevices?.getUserMedia) {
      setNotice('Chrome did not expose microphone capture for this page. Check that you opened the app at localhost and that microphone access is allowed.');
      return false;
    }
    try {
      const audio = selectedMicrophone === 'default' ? true : { deviceId: { exact: selectedMicrophone } };
      const stream = await navigator.mediaDevices.getUserMedia({ audio });
      microphoneStreamRef.current?.getTracks?.().forEach((track) => track.stop());
      microphoneStreamRef.current = stream;
      const context = new AudioContext();
      audioContextRef.current = context;
      const source = context.createMediaStreamSource(stream);
      const analyser = context.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      analyserRef.current = analyser;
      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteFrequencyData(data);
        const level = data.reduce((total, value) => total + value, 0) / Math.max(1, data.length * 255);
        setMicLevel(Math.min(1, level * 2.5));
        micFrameRef.current = requestAnimationFrame(tick);
      };
      tick();
      const devices = await navigator.mediaDevices.enumerateDevices();
      setMicrophones(devices.filter((device) => device.kind === 'audioinput'));
      return true;
    } catch (error) {
      setNotice(`Microphone permission was not granted: ${error.message}`);
      return false;
    }
  }

  function stopMicrophoneMeter() {
    microphoneStreamRef.current?.getTracks?.().forEach((track) => track.stop());
    microphoneStreamRef.current = null;
    cancelAnimationFrame(micFrameRef.current);
    micFrameRef.current = null;
    analyserRef.current = null;
    const context = audioContextRef.current;
    audioContextRef.current = null;
    context?.close?.().catch(() => {});
    setMicLevel(0);
  }

  async function toggleMicrophoneTest() {
    if (micTestActive) {
      stopMicrophoneMeter();
      setMicTestActive(false);
      setNotice('Microphone test stopped.');
      return;
    }
    const started = await startMicrophoneMeter();
    if (started) {
      setMicTestActive(true);
      setNotice('Microphone test active. Speak now; the input bar should move when Chrome hears you.');
    }
  }

  async function startListening() {
    if (listeningIntentRef.current) return;
    const sessionId = createSpeechSessionId('dashboard');
    const session = createSpeechProvider({
      provider: recognitionProvider,
      model: recognitionProvider === 'vosk' ? localVoskModel : localVoiceModel,
      profile: recognitionProfile,
      microphoneId: selectedMicrophone,
      language: recognitionLanguage || 'en-US',
      device: recognitionHardware,
      onStatus: (status, details = {}) => {
        if (details.provider) setActiveRecognitionProvider({ provider: details.provider, model: details.modelLabel || details.modelId, backend: details.backend || details.device, status });
        if (status === 'starting') setNotice('Starting speech recognition…');
        if (status === 'downloading') setNotice(`Downloading local Whisper ${localVoiceModel} model…`);
        if (status === 'download_progress' && details.provider === 'vosk-local') setNotice(`Downloading local Vosk model… ${Math.round(Number(details.progress || 0))}%`);
        if (status === 'loading' && details.provider === 'vosk-local') setNotice('Loading the local Vosk model…');
        if (status === 'download_progress') setNotice(`Downloading local Whisper model… ${Math.round(Number(details.progress?.progress || 0))}%`);
        if (status === 'loading') setNotice('Loading the local Whisper model…');
        if (status === 'ready') setNotice('Local Whisper is ready. Starting the microphone…');
        if (status === 'input') setMicLevel(Math.min(1, Number(details.level || 0) * 2.5));
        if (status === 'processing') setNotice('Processing speech locally…');
        if (status === 'listening') {
          setIsListening(true);
          setNotice('Listening for spoken scripture references…');
          clearTimeout(recognitionWatchdogRef.current);
          recognitionWatchdogRef.current = setTimeout(() => {
            if (listeningIntentRef.current && !liveTranscript && !interimTranscriptRef.current) {
              setNotice('Chrome is listening, but it has not returned any speech text. Check the selected Windows microphone or try Edge.');
            }
          }, 8000);
        }
        if (status === 'audio') setNotice('Microphone opened. Speak a reference such as John chapter 3 verse 16.');
        if (status === 'sound') setNotice('Sound detected. Speak the complete scripture reference now.');
        if (status === 'speech') setNotice('Speech detected. Processing what you said…');
        if (status === 'speech_end') setNotice('Speech ended. Checking the reference…');
        if (status === 'no_result') {
          listeningIntentRef.current = false;
          recognitionRef.current = null;
          setIsListening(false);
          setNotice(details.heardSound
            ? 'Chrome detected sound but its speech service returned no words. Try Edge or check Chrome speech recognition/network settings.'
            : 'Chrome opened the microphone but detected no sound signal. Windows may be muting the input or using the wrong device.');
        }
      },
      onInterim: (interim) => {
        clearTimeout(recognitionWatchdogRef.current);
        interimTranscriptRef.current = interim;
        setInterimTranscript(interim);
        clearTimeout(interimTimerRef.current);
        interimTimerRef.current = setTimeout(() => {
          const chunk = interimTranscriptRef.current.trim();
          interimTranscriptRef.current = '';
          setInterimTranscript('');
          if (chunk) processChunk(chunk);
        }, CHUNK_SILENCE_MS);
      },
      onFinal: (spoken, confidence = 0) => {
        clearTimeout(interimTimerRef.current);
        interimTranscriptRef.current = '';
        setInterimTranscript('');
        clearTimeout(recognitionWatchdogRef.current);
        setLiveTranscript((value) => `${value} ${spoken}`.trim());
        const parsedResult = voiceEngineRef.current.detect(spoken, { speechConfidence: confidence });
        const parsed = parsedResult.reference || parseScriptureReferences(spoken)[0];
        if (parsed) {
          const range = parsed.verseEnd && parsed.verseEnd !== parsed.verseStart ? `:${parsed.verseStart}-${parsed.verseEnd}` : `:${parsed.verseStart}`;
          setNotice(`Recognized ${parsed.book} ${parsed.chapter}${parsed.chapterOnly ? '' : range}.`);
        } else {
          setNotice(`Heard “${spoken}”.`);
        }
        chunkBufferRef.current = `${chunkBufferRef.current} ${spoken}`.trim();
        transcriptChunksRef.current = [...transcriptChunksRef.current, { text: spoken, timestamp: Date.now() }].slice(-40);
        clearTimeout(chunkTimerRef.current);
        chunkTimerRef.current = setTimeout(() => {
          const chunk = chunkBufferRef.current;
          chunkBufferRef.current = '';
          processChunk(chunk);
        }, CHUNK_SILENCE_MS);
        if (chunkBufferRef.current.split(/\s+/).length >= CHUNK_WORD_LIMIT) {
          const chunk = chunkBufferRef.current;
          chunkBufferRef.current = '';
          processChunk(chunk);
        }
      },
      onAlternative: (alternatives, isFinal) => {
        if (!isFinal) return;
        const result = voiceEngineRef.current.detectAlternatives(alternatives);
        if (result.requiresConfirmation && result.canonicalReference) {
          setNotice(`Possible reference: ${result.canonicalReference}. Confirm before presenting.`);
        }
      },
      onError: (error, { fatal, provider, stage } = {}) => {
        if ((provider === 'whisper-local' || provider === 'vosk-local') && stage && stage !== 'microphone') {
          setNotice(`${provider === 'vosk-local' ? 'Vosk' : 'Whisper'} recognition error: ${error}. Restart Listen or switch providers manually.`);
          return;
        }
        if (fatal) {
          listeningIntentRef.current = false;
          recognitionRef.current = null;
          setIsListening(false);
          setNotice(error === 'network'
            ? 'Speech recognition needs the browser speech service. Check your internet connection or use the manual reference box.'
            : error === 'not-allowed' || error === 'service-not-allowed'
              ? 'Microphone access was blocked. Allow microphone access for localhost, then try Listen again.'
              : `Microphone: ${error}`);
        } else if (error === 'no-speech') {
          setNotice('Chrome received no recognisable speech. Check the selected Windows microphone and say “John chapter 3 verse 16” clearly.');
        } else if (error === 'no-match') {
          setNotice('Chrome heard audio but could not recognise the words. Try saying “John chapter 3 verse 16” slowly, or use the reference search below.');
        } else if (error) {
          setNotice(`Speech recognition error: ${error}. Try the manual reference box below.`);
        }
      },
    });
    claimSpeechSession(sessionId, session);
    if (!session.supported) {
      setNotice('This browser does not support speech recognition. Open Shema in Chrome or Edge, allow microphone access, or enter a scripture reference manually.');
      releaseSpeechSession(sessionId, session);
      return;
    }
    if (session.initialize) {
      try { await session.initialize(); } catch (error) { releaseSpeechSession(sessionId, session); setNotice(`Local recognition could not start: ${error.message}`); return; }
    }
    listeningIntentRef.current = true;
    // Chrome's SpeechRecognition owns the microphone while it is active.
    // Opening a second getUserMedia stream here can make the recognizer hear
    // the device-open event but not the user's speech on some Windows drivers.
    stopMicrophoneMeter();
    setLiveTranscript('');
    setInterimTranscript('');
    clearTimeout(recognitionWatchdogRef.current);
    recognitionRef.current = session;
    recognitionSessionIdRef.current = sessionId;
    try { await session.start(); } catch (error) { listeningIntentRef.current = false; setIsListening(false); setNotice(`Microphone could not start: ${error.message}`); }
  }

  function stopListening() {
    listeningIntentRef.current = false;
    recognitionRef.current?.stop();
    if (recognitionSessionIdRef.current) releaseSpeechSession(recognitionSessionIdRef.current, recognitionRef.current);
    recognitionRef.current = null;
    recognitionSessionIdRef.current = null;
    clearTimeout(recognitionRestartRef.current);
    recognitionRestartRef.current = null;
    stopMicrophoneMeter();
    setMicTestActive(false);
    clearTimeout(chunkTimerRef.current);
    clearTimeout(interimTimerRef.current);
    clearTimeout(recognitionWatchdogRef.current);
    chunkBufferRef.current = '';
    interimTranscriptRef.current = '';
    setInterimTranscript('');
    setIsListening(false);
    setActiveRecognitionProvider(null);
  }

  async function clearLive() {
    setLiveVerse(null);
    broadcastPresentation({ type: 'clear' });
    if (church?.id && !isLocalMode) await supabase.from('live_sessions').upsert({ church_id: church.id, branch_id: branch?.id || null, is_cleared: true, updated_at: new Date().toISOString() }, { onConflict: 'church_id,branch_id' });
    setNotice('Live output cleared.');
  }

  async function restorePrevious() {
    const previous = session.length > 1 ? session[session.length - 2] : null;
    if (!previous) {
      setNotice('There is no previous scripture in this session.');
      return;
    }
    setCurrentVerse(previous);
    await publishToLive(previous);
    setNotice(`${previous.reference} restored to live output.`);
  }

  function broadcastScheduleItem(message) {
    broadcastPresentation(message);
    if (message.type === 'song') {
      setLiveVerse({ type: 'song', title: message.title, body: message.lyrics, songTitle: message.title, songArtist: message.artist, reference: message.sectionLabel, text: message.lyrics });
      setNotice(`${message.title} · ${message.sectionLabel} sent to the live output.`);
    }
    if (message.type === 'announcement') {
      setLiveVerse({ type: 'announcement', title: message.title, body: message.body, text: message.body });
      setNotice(`${message.title} sent to the live output.`);
    }
    if (message.type === 'media') {
      setLiveVerse({ type: 'media', title: message.title, mediaType: message.mediaType, storageUrl: message.storageUrl, sourceUrl: message.sourceUrl, presentationConfig: message.presentationConfig || {} });
      setNotice(`${message.title} sent to the live output.`);
    }
  }

  const scheduledItem = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return services[0] || null;
    return services.find((item) => JSON.stringify(item).toLowerCase().includes(query)) || null;
  }, [search, services]);
  const currentItem = currentVerse || scheduledItem;

  async function changeWorkspace(event) {
    setWorkspaceError('');
    const workspaceId = typeof event === 'string' ? event : event?.target?.value;
    if (!workspaceId) return;
    const result = await switchWorkspace(workspaceId);
    if (result.error) {
      setWorkspaceError(result.error.message);
      return;
    }
    const next = result.data?.active;
    if (next?.type === 'platform') navigate('/platform');
    else if (next?.type === 'organisation') navigate('/organisation');
    else if (next?.type === 'church') navigate('/church');
    else if (next?.type === 'branch') navigate('/branch');
    else if (next?.type === 'personal_voice') navigate('/voice');
  }

  async function openChurchManagement() {
    const tenantWorkspace = workspaces.find((item) => ['organisation', 'church', 'branch'].includes(item.type));
    if (!tenantWorkspace) {
      navigate('/setup');
      return;
    }
    const result = await switchWorkspace(tenantWorkspace.id);
    if (result.error) {
      setWorkspaceError(result.error.message);
      return;
    }
    navigate(tenantWorkspace.type === 'organisation' ? '/organisation' : '/church');
  }

  function closeMobile() {
    setMobileOpen(false);
  }

  const eligibleServices = useMemo(() => services.filter((service) => serviceIsEligibleUpcoming(service)), [services]);
  const activeService = useMemo(() => eligibleServices.find((service) => service.status === 'in_progress') || null, [eligibleServices]);
  const nextService = useMemo(() => eligibleServices.filter((service) => service.status !== 'in_progress').sort((a, b) => serviceTimestamp(a) - serviceTimestamp(b))[0] || null, [eligibleServices]);
  const sidebarService = activeService || nextService;
  const recentServices = useMemo(() => serviceHistory.filter(serviceIsHistory).sort((a, b) => serviceTimestamp(b) - serviceTimestamp(a)), [serviceHistory]);
  const configuredRecognitionName = recognitionProvider === 'vosk' ? 'Vosk local' : recognitionProvider === 'whisper' ? 'Whisper local' : recognitionProvider === 'browser' ? 'Browser' : 'Automatic';
  const recognitionProviderName = activeRecognitionProvider?.provider === 'vosk-local' ? 'Vosk local' : activeRecognitionProvider?.provider === 'whisper-local' ? 'Whisper local' : activeRecognitionProvider?.provider === 'browser' ? 'Browser' : configuredRecognitionName;
  const recognitionModelName = activeRecognitionProvider?.model || (recognitionProvider === 'vosk' ? 'Small English' : recognitionProvider === 'whisper' || recognitionProvider === 'automatic' ? `Whisper ${localVoiceModel}` : 'Browser speech');
  const recognitionStatus = isListening ? (isProcessingNLP ? 'Processing' : 'Listening') : 'Ready';

  return (
    <div className="min-h-screen bg-[#10151D] font-sans text-[#F3F5F8]">
      {mobileOpen && <button aria-label="Close navigation" onClick={closeMobile} className="fixed inset-0 z-40 bg-black/70 lg:hidden" />}

      <aside className={`fixed inset-y-0 left-0 z-50 flex w-[278px] flex-col border-r border-[#303B4B] bg-[#171C25] transition-transform duration-200 ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}>
        <div className="flex h-[76px] shrink-0 items-center border-b border-[#303B4B] px-6">
          <VoiceMark />
          <button className="ml-auto rounded-full border border-[#667284] px-1.5 py-0.5 text-xs text-[#C6D0DB]" aria-label="Workspace menu">⌄</button>
        </div>

        <div className="p-4">
          <div className="rounded-xl border border-[#354253] bg-[#1D232D] p-3">
            <p className="mb-2 text-[10px] uppercase tracking-[.2em] text-[#8391A1]">Workspace</p>
            <WorkspaceSwitcher />
          </div>
        </div>

        <nav className="shema-sidebar-scroll flex-1 overflow-y-auto px-3 pb-4">
          <button onClick={() => navigate('/service-planner')} className="mb-5 flex w-full items-center gap-3 rounded-lg bg-[#315A75] px-4 py-3 text-left text-sm font-semibold text-white shadow-[0_6px_20px_rgba(83,211,231,.12)] hover:bg-[#3C6E8B]"><span className="flex h-5 w-5 items-center justify-center rounded-full border border-[#83D3E7] text-lg leading-none text-[#83D3E7]">+</span>New Service</button>

          <p className="mb-2 px-3 text-[10px] uppercase tracking-[.22em] text-[#738397]">Shema Voice</p>
          <div className="space-y-1">
            <NavItem href="/voice" label="Voice dashboard" icon="⌂" active onClick={closeMobile} />
            <NavItem href="/operator" label="Live presentation" icon="✦" onClick={closeMobile} />
            <NavItem href="/service-planner" label="Service planner" icon="≡" onClick={closeMobile} />
            <NavItem href="/songs" label="Song library" icon="♫" onClick={closeMobile} />
            <NavItem href="/operator" label="Scriptures" icon="▤" onClick={closeMobile} />
            <NavItem href="/sermon-studio" label="Sermons" icon="◉" onClick={closeMobile} />
            <NavItem href="/media" label="Media library" icon="▣" onClick={closeMobile} />
            <NavItem href="/themes" label="Themes" icon="◈" onClick={closeMobile} />
            <NavItem href="/announcements" label="Announcements" icon="◌" onClick={closeMobile} />
            <NavItem href="/voice/settings" label="Voice settings" icon="⚙" onClick={closeMobile} />
          </div>

          {recentServices.length > 0 && <div className="mt-7 border-t border-[#303B4B] pt-5">
            <p className="mb-3 px-3 text-[10px] uppercase tracking-[.22em] text-[#738397]">Recent services</p>
            <div className="space-y-1">
              {recentServices.map((item) => <button key={item.id || item.title} onClick={() => navigate(item.id ? `/service-planner?service_id=${encodeURIComponent(item.id)}` : '/service-planner')} className="block w-full truncate px-3 py-1 text-left text-sm text-[#A5B0BF] hover:text-white">{item.title || item}</button>)}
            </div>
          </div>}
        </nav>

        <div className="border-t border-[#303B4B] p-4">
          {sidebarService && <div className="rounded-xl border border-[#303B4B] bg-[#202630] p-4">
            <p className="text-sm font-semibold text-white">{activeService ? 'Active service' : 'Upcoming service'}</p>
            <p className="mt-2 truncate text-sm text-[#D9E0E7]">{sidebarService.title}</p>
            <p className="mt-1 text-xs text-[#83D3E7]">{formatServiceTime(sidebarService, activeWorkspace?.timezone)}</p>
            <button onClick={() => navigate(`/service-planner?service_id=${encodeURIComponent(sidebarService.id)}`)} className="mt-4 w-full rounded-lg border border-[#3D4B5E] bg-[#252D38] px-3 py-2 text-xs text-[#D9E0E7] hover:border-[#83D3E7]">View schedule</button>
            <button onClick={() => navigate(`/operator?service_id=${encodeURIComponent(sidebarService.id)}`)} className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-[#83D3E7] px-3 py-2.5 text-xs font-semibold text-[#14202A] hover:bg-[#9BE0EF]">▶ {activeService ? 'Resume presentation' : 'Start presentation'}</button>
          </div>}
          <button onClick={signOut} className="mt-4 flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-[#A5B0BF] hover:bg-red-950/30 hover:text-red-200"><Glyph>↪</Glyph>Sign out</button>
        </div>
      </aside>

      <main className="min-h-screen lg:pl-[278px]">
        <header className="flex min-h-[72px] items-center gap-4 border-b border-[#303B4B] bg-[#171C25] px-5 py-3 sm:px-8">
          <button aria-label="Open navigation" onClick={() => setMobileOpen(true)} className="rounded-lg border border-[#354253] px-3 py-2 text-[#A5B0BF] lg:hidden">☰</button>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[.22em] text-[#83D3E7]">Shema Voice</p>
            <h1 className="truncate font-sans text-xl font-semibold text-[#F4F7FA] sm:text-2xl">Voice dashboard</h1>
            <p className="truncate text-xs text-[#8E9BAB]">{activeWorkspace?.name || 'My Shema Voice'}</p>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <button type="button" onClick={() => setHelpOpen(true)} aria-label="Help and support" title="Help and support" className="rounded-lg border border-[#354253] px-3 py-2 text-sm text-[#C1CBD6] hover:border-[#83D3E7]">?</button>
            <div className="relative">
              <button type="button" aria-label="Open Shema products" aria-expanded={launcherOpen} onClick={() => setLauncherOpen((value) => !value)} className="rounded-lg border border-[#354253] px-3 py-2 text-sm text-[#C1CBD6] hover:border-[#83D6E8]"><span className="grid grid-cols-3 gap-0.5" aria-hidden="true">{Array.from({ length: 9 }, (_, index) => <span key={index} className="h-1 w-1 rounded-full bg-current" />)}</span></button>
              {launcherOpen && <div className="absolute right-0 top-12 z-40 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-[#354253] bg-[#202630] p-3 shadow-2xl"><p className="px-2 pb-2 text-[10px] uppercase tracking-[.2em] text-[#8391A1]">Shema products</p><div className="space-y-2"><div className="rounded-lg border border-[#354253] bg-[#171D26] p-3"><div className="flex items-start gap-3"><span className="text-lg text-[#83D6E8]">♩</span><div className="min-w-0 flex-1"><p className="text-sm font-semibold text-white">Shema Voice</p><p className="mt-1 text-[11px] leading-5 text-[#9BAABB]">Scripture detection, Bible presentation, songs, hymns, media and service planning.</p><p className="mt-2 text-[10px] uppercase tracking-widest text-emerald-300">Active</p></div><button type="button" onClick={() => { setLauncherOpen(false); navigate('/voice'); }} className="rounded-md border border-[#3D566B] px-2 py-1 text-[10px] text-[#BCEAF4]">Open</button></div></div><div className="rounded-lg border border-[#354253] bg-[#171D26] p-3"><div className="flex items-start gap-3"><span className="text-lg text-[#83D6E8]">♧</span><div className="min-w-0 flex-1"><p className="text-sm font-semibold text-white">Church Management</p><p className="mt-1 text-[11px] leading-5 text-[#9BAABB]">Church administration, members, attendance, giving and ministry operations.</p><p className={`mt-2 text-[10px] uppercase tracking-widest ${churchManagementStatus === 'active' ? 'text-emerald-300' : churchManagementStatus === 'setup_incomplete' ? 'text-amber-300' : 'text-[#8391A1]'}`}>{churchManagementStatus === 'active' ? 'Active' : churchManagementStatus === 'setup_incomplete' ? 'Setup incomplete' : 'Not activated'}</p></div>{churchManagementStatus === 'active' ? <button type="button" onClick={() => { setLauncherOpen(false); openChurchManagement(); }} className="rounded-md border border-[#3D566B] px-2 py-1 text-[10px] text-[#BCEAF4]">Open</button> : <button type="button" onClick={() => { setLauncherOpen(false); navigate('/setup'); }} className="rounded-md bg-[#83D6E8] px-2 py-1 text-[10px] font-semibold text-[#14202A]">{churchManagementStatus === 'setup_incomplete' ? 'Continue' : 'Get started'}</button>}</div></div></div></div>}
            </div>
            <div className="relative">
              <button type="button" onClick={() => setProfileOpen((value) => !value)} aria-expanded={profileOpen} className="flex items-center gap-2 rounded-lg border border-[#354253] px-2 py-1.5 text-xs text-[#C1CBD6] hover:border-[#83D3E7]"><span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#83D3E7] font-semibold text-[#14202A]">{(profile?.full_name || 'A').slice(0, 1).toUpperCase()}</span><span className="hidden max-w-28 truncate sm:inline">{profile?.full_name || 'Account'}</span><span aria-hidden="true">⌄</span></button>
              {profileOpen && <div className="absolute right-0 top-12 z-30 w-52 rounded-xl border border-[#354253] bg-[#202630] p-2 shadow-2xl"><p className="px-3 py-2 text-xs text-[#92A1B0]">{activeWorkspace?.name || 'My Shema Voice'}</p><button onClick={signOut} className="w-full rounded-lg px-3 py-2 text-left text-xs text-red-200 hover:bg-red-950/40">Sign out</button></div>}
            </div>
          </div>
        </header>

        <div className="border-b border-[#303B4B] bg-[#101A25] px-5 py-4 sm:px-8">
          {workspaceError && <p className="mb-3 rounded-lg border border-red-800 bg-red-950/40 px-3 py-2 text-xs text-red-200">{workspaceError}</p>}
          {notice && <p className="mb-3 rounded-lg border border-[#38576A] bg-[#173342] px-3 py-2 text-xs text-[#BCEAF4]">{notice}</p>}
          <div className="mb-3 flex min-w-0 items-center gap-3">
            <div className="min-w-0 flex-1"><p className="text-[10px] font-semibold uppercase tracking-[.2em] text-[#83D3E7]">Current service</p><p className="mt-1 truncate text-sm text-[#C8D1DB]">{services[0]?.title ? <>{services[0].title} <span className="text-[#718092]">/ {services[0]?.status === 'in_progress' ? 'Live presentation' : 'Service planner'}</span></> : <>No active service · <Link to="/service-planner" className="text-[#83D3E7] hover:underline">Open Service Planner</Link></>}</p></div>
            {(liveTranscript || interimTranscript) && <span className="hidden max-w-sm truncate text-xs text-[#8FA5B6] lg:block" title={`${liveTranscript} ${interimTranscript}`}>Heard: {liveTranscript} {interimTranscript}</span>}
          </div>

          <div className="grid gap-3 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,.85fr)]">
            <section aria-label="Recognition toolbar" className="relative min-w-0 rounded-xl border border-[#354253] bg-[#17212C] p-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="mr-auto min-w-0"><p className="text-[10px] font-semibold uppercase tracking-[.18em] text-[#83D3E7]">Recognition</p><p className="mt-1 truncate text-xs text-[#C7D6E2]"><span className={`mr-2 inline-block h-2 w-2 rounded-full ${isListening ? 'bg-emerald-300' : 'bg-[#6B7D8D]'}`} />{recognitionStatus} · {recognitionProviderName} <span className="text-[#8395A5]">· {recognitionModelName}</span></p></div>
                {(isListening || micTestActive) && <div className="flex min-w-[150px] flex-1 items-center gap-2 rounded-lg border border-[#354253] bg-[#101A25] px-2 py-1.5 text-[10px] text-[#B9C9D7]" aria-label="Microphone input level"><span className="shrink-0 uppercase tracking-widest text-[#83D3E7]">Mic</span><span className="h-2 min-w-10 flex-1 overflow-hidden rounded-full bg-[#263746]"><span className="block h-full rounded-full bg-[#83D3E7] transition-[width]" style={{ width: `${Math.round(micLevel * 100)}%` }} /></span><span className="shrink-0">{micLevel > 0.06 ? 'Signal' : 'Speak'}</span></div>}
                <button type="button" onClick={() => setRecognitionSettingsOpen((value) => !value)} aria-label="Recognition settings" aria-expanded={recognitionSettingsOpen} title="Recognition settings" className="rounded-lg border border-[#354253] px-3 py-2 text-sm text-[#C1CBD6] hover:border-[#83D3E7]">⚙</button>
                <button type="button" onClick={isListening ? stopListening : startListening} className={`rounded-lg border px-3 py-2 text-xs font-semibold ${isListening ? 'border-red-400/60 bg-red-950/40 text-red-200' : 'border-emerald-400/50 bg-emerald-950/30 text-emerald-200'}`}>{isListening ? 'Stop listening' : 'Start listening'}</button>
              </div>
              {recognitionSettingsOpen && <div className="absolute left-3 right-3 top-[calc(100%+8px)] z-50 rounded-xl border border-[#405166] bg-[#202630] p-4 shadow-2xl"><div className="flex items-start justify-between gap-4"><div><p className="text-sm font-semibold text-white">Recognition settings</p><p className="mt-1 text-[11px] text-[#9BAABB]">Choose the provider and microphone used by Listen.</p></div><button type="button" onClick={() => setRecognitionSettingsOpen(false)} className="text-lg text-[#A5B0BF]" aria-label="Close recognition settings">×</button></div><div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-xs text-[#C7D6E2]">Provider<select aria-label="Speech recognition provider" value={recognitionProvider} onChange={(event) => { const value = event.target.value; setRecognitionProvider(value); saveLocalVoiceSettings({ provider: value }); }} className="mt-1 w-full rounded-lg border border-[#354253] bg-[#17212C] px-2 py-2 text-xs text-[#C1CBD6]"><option value="automatic">Automatic recognition</option><option value="browser">Browser recognition</option><option value="whisper">Whisper local</option><option value="vosk">Vosk local</option></select></label>{(recognitionProvider === 'whisper' || recognitionProvider === 'automatic') && <label className="text-xs text-[#C7D6E2]">Whisper model<select aria-label="Whisper model" value={localVoiceModel} onChange={(event) => { const value = event.target.value; setLocalVoiceModel(value); saveLocalVoiceSettings({ model: value }); }} className="mt-1 w-full rounded-lg border border-[#354253] bg-[#17212C] px-2 py-2 text-xs text-[#C1CBD6]"><option value="tiny">Whisper Tiny</option><option value="base">Whisper Base</option><option value="small">Whisper Small</option></select></label>}{recognitionProvider === 'vosk' && <label className="text-xs text-[#C7D6E2]">Vosk profile<select aria-label="Vosk profile" value={recognitionProfile} onChange={(event) => { const value = event.target.value; setRecognitionProfile(value); saveLocalVoiceSettings({ voskProfile: value }); }} className="mt-1 w-full rounded-lg border border-[#354253] bg-[#17212C] px-2 py-2 text-xs text-[#C1CBD6]"><option value="natural">Vosk preaching</option><option value="scripture">Vosk scripture mode</option></select></label>}<label className="text-xs text-[#C7D6E2]">Microphone<select aria-label="Microphone" value={selectedMicrophone} onChange={(event) => { const value = event.target.value; setSelectedMicrophone(value); saveLocalVoiceSettings({ microphoneId: value }); }} className="mt-1 w-full rounded-lg border border-[#354253] bg-[#17212C] px-2 py-2 text-xs text-[#C1CBD6]"><option value="default">Default microphone</option>{microphones.filter((device) => device.deviceId !== 'default').map((device, index) => <option key={device.deviceId} value={device.deviceId}>{device.label || `Microphone ${index + 1}`}</option>)}</select></label><label className="text-xs text-[#C7D6E2]">Language<select aria-label="Recognition language" value={recognitionLanguage} onChange={(event) => { const value = event.target.value; setRecognitionLanguage(value); saveLocalVoiceSettings({ language: value }); }} className="mt-1 w-full rounded-lg border border-[#354253] bg-[#17212C] px-2 py-2 text-xs text-[#C1CBD6]"><option value="en-US">English (US)</option><option value="en-GB">English (UK)</option><option value="en-NG">English (Nigeria)</option></select></label><label className="text-xs text-[#C7D6E2]">Hardware<select aria-label="Recognition hardware" value={recognitionHardware} onChange={(event) => { const value = event.target.value; setRecognitionHardware(value); saveLocalVoiceSettings({ hardware: value }); }} className="mt-1 w-full rounded-lg border border-[#354253] bg-[#17212C] px-2 py-2 text-xs text-[#C1CBD6]"><option value="auto">Automatic GPU / CPU fallback</option><option value="wasm">CPU compatibility mode</option><option value="webgpu">GPU acceleration</option></select></label><label className="text-xs text-[#C7D6E2]">Fallback preference<select aria-label="Fallback preference" value={fallbackPreference} onChange={(event) => { const value = event.target.value; setFallbackPreference(value); saveLocalVoiceSettings({ fallbackPreference: value }); }} className="mt-1 w-full rounded-lg border border-[#354253] bg-[#17212C] px-2 py-2 text-xs text-[#C1CBD6]"><option value="browser">Use browser if local is unavailable</option><option value="local">Prefer local recognition</option></select></label></div><div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#354253] pt-3"><button type="button" onClick={toggleMicrophoneTest} className={`rounded-lg border px-3 py-2 text-xs font-semibold ${micTestActive ? 'border-red-400/60 bg-red-950/40 text-red-200' : 'border-[#83D3E7]/50 bg-[#173342] text-[#BCEAF4]'}`}>{micTestActive ? 'Stop microphone test' : 'Test microphone'}</button><Link to="/voice/settings" onClick={() => setRecognitionSettingsOpen(false)} className="text-xs text-[#83D3E7] hover:underline">Advanced Voice Recognition Settings →</Link></div></div>}
            </section>

            <section aria-label="Presentation toolbar" className="min-w-0 rounded-xl border border-[#354253] bg-[#17212C] p-3"><div className="flex flex-wrap items-center gap-2"><p className="mr-auto text-[10px] font-semibold uppercase tracking-[.18em] text-[#83D3E7]">Presentation</p><select aria-label="Bible translation" value={selectedTranslation.id} onChange={(event) => { const next = translations.find((translation) => translation.id === event.target.value) || selectedTranslation; setSelectedTranslation(next); saveLocalVoiceSettings({ translationId: next.id }); }} className="max-w-28 rounded-lg border border-[#354253] bg-[#202630] px-2 py-2 text-xs text-[#C1CBD6]"><option value="">Bible</option>{translations.map((translation) => <option key={translation.id} value={translation.id}>{translation.abbreviation}</option>)}</select><select aria-label="Presentation theme" value={activeTheme?.id || ''} onChange={(event) => { const next = presentationThemes.find((theme) => theme.id === event.target.value) || null; setActiveTheme(next); saveLocalVoiceSettings({ themeId: next?.id || '' }); }} className="max-w-32 rounded-lg border border-[#354253] bg-[#202630] px-2 py-2 text-xs text-[#C1CBD6]" disabled={!presentationThemes.length}><option value="">{presentationThemes.length ? 'Theme' : 'Default theme'}</option>{presentationThemes.map((theme) => <option key={theme.id} value={theme.id}>{theme.name}</option>)}</select><select aria-label="Presentation mode" value={presentationMode} onChange={(event) => { const value = event.target.value; setPresentationMode(value); saveLocalVoiceSettings({ presentationMode: value }); }} className="max-w-32 rounded-lg border border-[#354253] bg-[#202630] px-2 py-2 text-xs text-[#C1CBD6]"><option value="manual">Manual mode</option><option value="automatic">Automatic mode</option></select><button type="button" onClick={openProjectionWindow} className="rounded-lg bg-[#83D3E7] px-3 py-2 text-xs font-semibold text-[#14202A]">Audience screen</button><button type="button" onClick={() => setAudienceFullscreenOpen(true)} className="rounded-lg border border-[#354253] px-3 py-2 text-xs text-[#C1CBD6] hover:border-[#83D3E7]">Fullscreen</button></div></section>
          </div>
        </div>

        <div className="space-y-6 p-5 sm:p-8">
          <section className="grid gap-5 xl:grid-cols-2">
            <PreviewCard item={currentItem} onSend={sendToLive} />
            <PreviewCard live item={liveVerse} />
          </section>

          <form onSubmit={handleQuickSearch} className="flex flex-wrap items-center gap-2 rounded-xl border border-[#303B4B] bg-[#1A2029] p-3">
            <div className="flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-[#3B4859] bg-[#222A34] px-3 py-2.5"><span className="text-[#AAB7C5]">⌕</span><input id="voice-quick-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search items or enter John 3:16..." className="w-full bg-transparent text-xs text-white outline-none placeholder:text-[#778697]" /></div>
            <button type="submit" disabled={loadingVerse} className="rounded-lg bg-[#83D3E7] px-4 py-2.5 text-xs font-semibold text-[#14202A] disabled:opacity-40">{loadingVerse ? 'Loading…' : 'Go'}</button>
            <button type="button" onClick={() => navigate('/songs')} className="rounded-lg border border-[#354253] bg-[#242C36] px-4 py-2.5 text-xs text-[#D2DAE3] hover:border-[#83D3E7]">♫ + Add Song</button>
            <button type="button" onClick={focusQuickSearch} className="rounded-lg border border-[#354253] bg-[#242C36] px-4 py-2.5 text-xs text-[#D2DAE3] hover:border-[#83D3E7]">▣ + Add Scripture</button>
            <button type="button" onClick={() => navigate('/media')} className="rounded-lg border border-[#354253] bg-[#242C36] px-4 py-2.5 text-xs text-[#D2DAE3] hover:border-[#83D3E7]">▧ + Add Media</button>
            <button type="button" onClick={() => navigate('/announcements')} className="rounded-lg border border-[#354253] bg-[#242C36] px-4 py-2.5 text-xs text-[#D2DAE3] hover:border-[#83D3E7]">◌ + Announcement</button>
            <button type="button" onClick={() => navigate('/service-planner')} aria-label="More service actions" className="rounded-lg border border-[#354253] bg-[#242C36] px-4 py-2.5 text-sm text-[#D2DAE3] hover:border-[#83D3E7]">•••</button>
          </form>

          {showSchedule && <section className="rounded-xl border border-[#303B4B] bg-[#101A25] p-4"><div className="mb-4 flex items-center justify-between"><div><p className="text-xs font-semibold uppercase tracking-widest text-[#83D3E7]">Service schedule</p><p className="mt-1 text-xs text-[#8FA0B1]">Drag items to reorder, select a scripture for Editor Preview, or send a song/slide live.</p></div><button onClick={() => setShowSchedule(false)} className="rounded-lg border border-[#354253] px-3 py-2 text-xs text-[#C1CBD6]">Close schedule</button></div><div className="min-h-[560px]"><SchedulePanel onLoadVerse={(ref) => loadVerse(ref, { force: true })} onBroadcast={broadcastScheduleItem} colors={{ primary: '#83D3E7' }} /></div></section>}

          {disambiguation.length > 0 && <section className="rounded-xl border border-[#8B6D1D] bg-[#2A2413] p-4"><div className="flex items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-widest text-[#E6C766]">Choose a scripture</p><p className="mt-1 text-xs text-[#CDBF98]">More than one possible reference was detected. Select the one you meant.</p></div><button onClick={() => setDisambiguation([])} className="text-xs text-[#D9C98D]">Dismiss</button></div><div className="mt-3 flex flex-wrap gap-2">{disambiguation.map((ref) => <button key={`${ref.book}-${ref.chapter}-${ref.verseStart}`} onClick={async () => { setDisambiguation([]); await loadVerse(ref, { force: true }); }} className="rounded-lg border border-[#B89836] bg-[#3B3218] px-3 py-2 text-xs text-[#F3E6B5] hover:bg-[#51431F]">{formatReference(ref)} <span className="ml-1 text-[#CDBF98]">{Math.round((ref.confidence || 0) * 100)}%</span></button>)}</div></section>}

          <section className="grid gap-4 lg:grid-cols-[1.2fr_.8fr]">
            <div className="rounded-xl border border-[#303B4B] bg-[#1A2029] p-4"><div className="flex items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-widest text-[#83D3E7]">Presentation controls</p><p className="mt-1 text-xs text-[#8FA0B1]">Preview and audience output stay independent in manual mode.</p></div><div className="flex gap-2"><button onClick={restorePrevious} disabled={!liveVerse} className="rounded-lg border border-[#354253] px-3 py-2 text-xs text-[#D2DAE3] disabled:opacity-40">Restore previous</button><button onClick={clearLive} disabled={!liveVerse} className="rounded-lg border border-red-400/50 px-3 py-2 text-xs text-red-200 disabled:opacity-40">Clear live</button></div></div><div className="mt-4 flex flex-wrap gap-2"><button onClick={() => currentVerse && loadVerse(resolveNavigation('prevVerse', currentVerse), { force: true })} disabled={!currentVerse || loadingVerse} className="rounded-lg border border-[#354253] px-3 py-2 text-xs text-[#D2DCE7] disabled:opacity-40">← Previous verse</button><button onClick={() => currentVerse && loadVerse(resolveNavigation('nextVerse', currentVerse), { force: true })} disabled={!currentVerse || loadingVerse} className="rounded-lg border border-[#354253] px-3 py-2 text-xs text-[#D2DCE7] disabled:opacity-40">Next verse →</button><button onClick={() => currentVerse && loadVerse(resolveNavigation('prevChapter', currentVerse), { force: true })} disabled={!currentVerse || loadingVerse} className="rounded-lg border border-[#354253] px-3 py-2 text-xs text-[#D2DCE7] disabled:opacity-40">← Chapter</button><button onClick={() => currentVerse && loadVerse(resolveNavigation('nextChapter', currentVerse), { force: true })} disabled={!currentVerse || loadingVerse} className="rounded-lg border border-[#354253] px-3 py-2 text-xs text-[#D2DCE7] disabled:opacity-40">Chapter →</button></div></div>
            <div className="rounded-xl border border-[#303B4B] bg-[#1A2029] p-4"><div className="flex items-center justify-between"><p className="text-xs font-semibold uppercase tracking-widest text-[#83D3E7]">Cross-references</p><span className="text-xs text-[#8091A2]">{isLoadingXRefs ? 'Loading…' : `${crossRefs.length} found`}</span></div>{crossRefs.length ? <div className="mt-3 space-y-2">{crossRefs.slice(0, 4).map((ref) => <button key={`${ref.book}-${ref.chapter}-${ref.verseStart}`} onClick={() => loadVerse(ref, { force: true })} className="block w-full rounded-lg border border-[#354253] bg-[#222A34] px-3 py-2 text-left text-xs text-[#D7E0E8] hover:border-[#83D3E7]"><span className="font-semibold text-[#BCEAF4]">{formatReference(ref)}</span><span className="ml-2 text-[#96A7B7]">{ref.text}</span></button>)}</div> : <p className="mt-3 text-xs text-[#7F90A2]">Load a passage with an AI key to generate related scriptures.</p>}</div>
          </section>

          <section className="rounded-xl border border-[#303B4B] bg-[#1A2029] p-4"><div className="flex flex-wrap items-center gap-3"><div className="mr-auto"><p className="text-xs font-semibold uppercase tracking-widest text-[#83D3E7]">Audience projection</p><p className="mt-1 text-xs text-[#8FA0B1]">Open a separate full-screen window for a second monitor or projector.</p></div><span className={`text-xs ${isProjecting ? 'text-emerald-300' : 'text-[#8091A2]'}`}>{isProjecting ? 'Connected' : 'Not open'}</span><span className="text-xs text-[#7F90A2]">Text size {projectionFontSize}</span><button onClick={() => setProjectionFontSize((size) => Math.max(1, size - 1))} className="rounded border border-[#354253] px-2 py-1 text-xs text-[#C1CBD6]">A−</button><button onClick={() => setProjectionFontSize((size) => Math.min(5, size + 1))} className="rounded border border-[#354253] px-2 py-1 text-xs text-[#C1CBD6]">A+</button><button onClick={openProjectionWindow} className="rounded-lg bg-[#83D3E7] px-3 py-2 text-xs font-semibold text-[#14202A]">{isProjecting ? 'Reopen projection' : 'Open projection'}</button></div></section>

          <section className="grid gap-5 lg:grid-cols-3">
            <FeatureCard icon="♫" accent="#53A5FF" title="Song Library" description="Browse, organise and preview songs for your service." action="Browse songs" onClick={() => navigate('/songs')} />
            <FeatureCard icon="▤" accent="#61E1B2" title="Scripture Quick Display" description="Display Bible passages quickly and beautifully." action="Open Bible" onClick={focusQuickSearch} />
            <FeatureCard icon="▧" accent="#9B70FF" title="Media & Announcement Slides" description="Add slides, images, videos and announcements." action="Open media" onClick={() => navigate('/media')} />
          </section>
        </div>
      </main>

      <AudienceFullscreen open={audienceFullscreenOpen} content={liveVerse} outputStatus={liveVerse ? 'live' : 'cleared'} theme={activeTheme} church={church} fontSize={projectionFontSize} onExit={exitAudienceFullscreen} onPrevious={currentVerse ? () => loadVerse(resolveNavigation('prevVerse', currentVerse), { force: true, automatic: true }) : undefined} onNext={currentVerse ? () => loadVerse(resolveNavigation('nextVerse', currentVerse), { force: true, automatic: true }) : undefined} />

      {helpOpen && <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-5" onClick={() => setHelpOpen(false)}><div className="w-full max-w-md rounded-2xl border border-[#3A485A] bg-[#202630] p-6" onClick={(event) => event.stopPropagation()}><div className="flex items-center justify-between"><h2 className="text-lg font-semibold text-white">Help & Support</h2><button onClick={() => setHelpOpen(false)} className="text-xl text-[#A5B0BF]">×</button></div><p className="mt-3 text-sm leading-6 text-[#A5B0BF]">Use Live presentation to operate scripture display, Service planner to prepare an order of service, and Library to manage songs and media.</p><div className="mt-5 flex flex-wrap gap-2"><Link to="/operator" onClick={() => setHelpOpen(false)} className="rounded-lg bg-[#83D3E7] px-3 py-2 text-xs font-semibold text-[#14202A]">Open presentation</Link><Link to="/media" onClick={() => setHelpOpen(false)} className="rounded-lg border border-[#455468] px-3 py-2 text-xs text-white">Open media library</Link></div></div></div>}
    </div>
  );
}
