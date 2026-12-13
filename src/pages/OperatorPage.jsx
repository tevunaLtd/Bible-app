import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import ShemaBrand from '../components/ShemaBrand';
import WorkspaceSwitcher from '../components/WorkspaceSwitcher';
import { supabase } from '../lib/supabase';
import { fetchVerseContent, formatReference, loadTranslationList } from '../lib/bibleApi';
import { FREE_TRANSLATIONS } from '../lib/constants';
import { createSpeechProvider, createShemaVoiceEngine, parseScriptureReferences, getLocalVoiceSettings, createSpeechSessionId, claimSpeechSession, releaseSpeechSession } from '../lib/voiceEngine';
import { createPresentationChannel, isCurrentPresentationMessage, presentationEnvelope, presentationWorkspaceId } from '../lib/presentationSession';
import { audienceSongSlide, buildSongPresentation, isSongPresentation, selectSongSlide as selectSongSlideContent, selectedSongSlide } from '../lib/presentationContent';
import AudienceFullscreen from '../components/AudienceFullscreen';

const SOURCE_TABS = [
  ['queue', '☷', 'Service queue'], ['scriptures', '▣', 'Scriptures'], ['songs', '♫', 'Songs'],
  ['hymns', '♪', 'Hymns'], ['media', '▧', 'Media'], ['announcements', '◇', 'Announcements'],
  ['slides', '▤', 'Custom slides'], ['countdown', '◷', 'Countdown'], ['history', '◌', 'Presentation history'],
];
const navItems = [
  ['/voice', '⌂', 'Voice dashboard'], ['/operator', '✦', 'Live presentation'], ['/service-planner', '☷', 'Service planner'],
  ['/songs', '♫', 'Songs & hymns'], ['/media', '▧', 'Media library'], ['/themes', '◈', 'Themes'],
];
const PANEL = 'rounded-xl border border-[#294156] bg-[#101E2B]';
const INPUT = 'w-full rounded-lg border border-[#334E64] bg-[#0B1825] px-3 py-2 text-sm text-[#E7F0F6] outline-none placeholder:text-[#6D8497] focus:border-[#83D6E8]';
const BUTTON = 'rounded-lg border border-[#38556A] px-3 py-2 text-xs font-semibold text-[#D8E5EC] transition hover:border-[#83D6E8] hover:text-white disabled:cursor-not-allowed disabled:opacity-40';
const PRIMARY = 'rounded-lg bg-[#83D6E8] px-3 py-2 text-xs font-semibold text-[#07131D] transition hover:bg-[#A7E6F2] disabled:cursor-not-allowed disabled:opacity-40';

function objectValue(value) {
  if (!value) return {};
  if (typeof value === 'object') return value;
  try { return JSON.parse(value); } catch { return {}; }
}
function listData(result) {
  const value = result?.data;
  if (Array.isArray(value)) return value;
  return value?.data || value?.items || [];
}
function contentFromServiceItem(item) {
  const body = objectValue(item?.content_json);
  const itemType = String(item?.item_type || body.item_type || '').toLowerCase();
  if (['song', 'hymn'].includes(itemType)) {
    const content = buildSongPresentation({
      id: item?.source_id || item?.id,
      title: item?.title || body.title,
      artist: body.snapshot_artist || body.artist || body.author,
      hymn_number: body.hymn_number || body.hymnNumber,
      sections: body.sections || body.snapshot_sections,
      sequence: body.sequence || body.snapshot_sequence,
      lyrics: body.lyrics || body.text,
    }, itemType, 'service');
    return { ...content, serviceItemId: item?.id, item };
  }
  return {
    id: item?.id, serviceItemId: item?.id,
    type: itemType === 'hymn' ? 'hymn' : itemType === 'song' ? 'song' : itemType || 'announcement',
    title: item?.title || body.title || 'Untitled item',
    subtitle: body.snapshot_artist || body.artist || body.author || itemType || 'Prepared item',
    reference: body.reference || body.snapshot_reference || '',
    text: body.text || body.lyrics || '', sections: body.sections || body.sequence || [],
    source: 'service', item,
  };
}
function contentFromSong(song, type) {
  return buildSongPresentation(song, type || song.song_type || 'song', 'library');
}
function contentFromMedia(item) {
  return {
    id: item.id, type: 'media', title: item.title || item.file_name || 'Media item',
    subtitle: item.media_type || item.mime_type || 'Media', mediaType: item.media_type || item.mime_type || '',
    storageUrl: item.storage_url || item.url || item.source_url || '', sourceUrl: item.source_url || item.storage_url || item.url || '',
    source: 'media', media: item,
  };
}
function statusLabel(session, preparedService) {
  if (session?.status === 'ended') return 'Ended';
  if (session?.output_status === 'live' || session?.status === 'live') return 'Live';
  if (preparedService) return 'Scheduled';
  return 'Standby';
}

function ContentPreview({ content, emptyMessage }) {
  if (!content) return <div className="flex min-h-[290px] flex-col items-center justify-center rounded-xl border border-dashed border-[#36556A] bg-[#0B1825] px-6 text-center"><div className="text-3xl text-[#4E8192]">✦</div><p className="mt-3 max-w-xs text-sm text-[#9DB1C0]">{emptyMessage}</p></div>;
  if (content.type === 'media') return <div className="overflow-hidden rounded-xl border border-[#36556A] bg-[#0B1825]">{content.storageUrl && String(content.mediaType).startsWith('image') ? <img src={content.storageUrl} alt={content.title} className="aspect-video w-full object-contain bg-black" /> : <div className="flex aspect-video items-center justify-center text-5xl text-[#83D6E8]">▧</div>}<div className="border-t border-[#294156] px-4 py-3"><p className="font-semibold text-white">{content.title}</p><p className="mt-1 text-xs text-[#8EA5B6]">{content.subtitle}</p></div></div>;
  if (content.type === 'scripture') return <div className="rounded-xl border border-[#36556A] bg-[#17334B] px-6 py-8 text-center"><p className="text-[10px] uppercase tracking-[.24em] text-[#83D6E8]">{content.translationName || 'Scripture'}</p><p className="mt-3 font-serif text-2xl leading-relaxed text-white">{content.text || 'Reference loaded'}</p><p className="mt-5 text-sm font-semibold text-[#A8DDE9]">{content.reference}</p></div>;
  const sections = Array.isArray(content.sections) ? content.sections : [];
  return <div className="rounded-xl border border-[#36556A] bg-[#17334B] px-6 py-6"><p className="text-[10px] uppercase tracking-[.24em] text-[#83D6E8]">{content.type}</p><p className="mt-2 text-xl font-semibold text-white">{content.title}</p><p className="mt-1 text-xs text-[#AFC3D0]">{content.subtitle}</p>{sections.length ? <div className="mt-5 space-y-3">{sections.slice(0, 4).map((section, index) => <div key={section.id || index} className="rounded-lg bg-[#0E2538] px-4 py-3"><p className="text-[10px] uppercase tracking-[.18em] text-[#83D6E8]">{section.label || section.name || 'Section ' + (index + 1)}</p><p className="mt-2 whitespace-pre-line font-serif text-sm leading-relaxed text-[#F1F6F8]">{section.lyrics || section.text || section.content || ''}</p></div>)}</div> : content.text ? <p className="mt-5 whitespace-pre-line font-serif text-lg leading-relaxed text-[#F1F6F8]">{content.text}</p> : <p className="mt-5 text-sm text-[#9DB1C0]">No prepared text is attached to this item yet.</p>}</div>;
}

function SongSectionPicker({ content, liveContent, onSelect }) {
  if (!isSongPresentation(content)) return null;
  const liveSlideId = liveContent?.slideId || liveContent?.id;
  return <div className="mt-3 space-y-2"><div className="flex items-center justify-between"><p className="text-[10px] uppercase tracking-[.18em] text-[#83D6E8]">Lyrics arrangement</p><span className="text-[11px] text-[#8198A9]">{content.slides.length} slides</span></div><div className="space-y-2">{content.slides.map((slide, index) => <button key={slide.slideId} type="button" onClick={() => onSelect(index)} className={'w-full rounded-lg border px-3 py-2 text-left transition ' + (index === Number(content.selectedSlideIndex || 0) ? 'border-[#83D6E8] bg-[#21465D]' : 'border-[#294156] bg-[#0B1825] hover:border-[#83D6E8]')}><div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold text-white">{slide.sectionLabel}</span><span className="text-[10px] text-[#8198A9]">Slide {index + 1}{slide.slideId === liveSlideId ? ' · LIVE' : ''}</span></div><p className="mt-1 whitespace-pre-line text-xs leading-5 text-[#BFD0DA]">{slide.lyrics}</p></button>)}</div></div>;
}

function AudiencePreview({ content, outputStatus, theme }) {
  const background = theme?.background_color || '#102C45';
  const text = theme?.text_color || '#FFFFFF';
  const accent = theme?.accent_color || '#83D6E8';
  return <div className="relative aspect-video overflow-hidden rounded-xl border border-[#36556A]" style={{ background }}>{outputStatus === 'blackout' ? <div className="flex h-full items-center justify-center text-xs uppercase tracking-[.24em] text-[#334A5A]">Blackout</div> : !content ? <div className="flex h-full flex-col items-center justify-center px-5 text-center text-[#8198A9]"><span className="text-2xl text-[#4E8192]">▣</span><p className="mt-2 text-sm">No live content. Prepare an item and select Send to Live.</p></div> : content.type === 'media' && content.storageUrl && String(content.mediaType).startsWith('image') ? <img src={content.storageUrl} alt={content.title} className="h-full w-full object-contain" /> : <div className="flex h-full flex-col items-center justify-center px-6 text-center"><p className="text-[9px] uppercase tracking-[.3em]" style={{ color: accent }}>{content.reference || content.sectionLabel || content.type}</p><p className="mt-3 max-w-[90%] whitespace-pre-line font-serif text-xl font-semibold leading-relaxed" style={{ color: text }}>{content.lyrics || content.text || content.title}</p><p className="mt-3 text-xs font-semibold" style={{ color: accent }}>{content.title}</p></div>}</div>;
}

export default function OperatorPage() {
  const { activeWorkspace, isLocalMode, signOut } = useAuth();
  const [searchParams] = useSearchParams();
  const requestedServiceId = searchParams.get('service_id');
  const [sourceTab, setSourceTab] = useState('scriptures');
  const [services, setServices] = useState([]);
  const [preparedService, setPreparedService] = useState(null);
  const [songs, setSongs] = useState([]);
  const [hymns, setHymns] = useState([]);
  const [media, setMedia] = useState([]);
  const [themes, setThemes] = useState([]);
  const [activeTheme, setActiveTheme] = useState(null);
  const [session, setSession] = useState(null);
  const [previewContent, setPreviewContent] = useState(null);
  const [liveContent, setLiveContent] = useState(null);
  const [outputStatus, setOutputStatus] = useState('standby');
  const [queue, setQueue] = useState([]);
  const [history, setHistory] = useState([]);
  const [query, setQuery] = useState('');
  const [manualReference, setManualReference] = useState('');
  const [translationList, setTranslationList] = useState(FREE_TRANSLATIONS);
  const [translation, setTranslation] = useState(FREE_TRANSLATIONS[0]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [detectedScripture, setDetectedScripture] = useState('');
  const [voiceError, setVoiceError] = useState('');
  const [recognitionMode, setRecognitionMode] = useState('manual');
  const [recognitionProvider] = useState(() => getLocalVoiceSettings().provider || 'automatic');
  const [localVoiceModel] = useState(() => getLocalVoiceSettings().model || 'base');
  const [announcementText, setAnnouncementText] = useState('');
  const [slideText, setSlideText] = useState('');
  const [countdownMinutes, setCountdownMinutes] = useState('5');
  const [projectionOpen, setProjectionOpen] = useState(false);
  const [audienceFullscreenOpen, setAudienceFullscreenOpen] = useState(false);
  const sessionRef = useRef(null);
  const revisionRef = useRef(0);
  const channelRef = useRef(null);
  const recognitionRef = useRef(null);
  const recognitionSessionIdRef = useRef(null);
  const engineRef = useRef(null);
  if (!engineRef.current) engineRef.current = createShemaVoiceEngine({ availableTranslations: FREE_TRANSLATIONS.map(item => item.id) });

  const workspaceId = presentationWorkspaceId(activeWorkspace, 'local');
  const projectionUrl = window.location.origin + '/projection/local?workspace=' + encodeURIComponent(workspaceId) + '&session=' + encodeURIComponent(session?.id || 'local-operator');
  const publishChannel = useCallback((payload) => channelRef.current?.postMessage(presentationEnvelope({ workspaceId, sessionId: sessionRef.current?.id || 'local-operator', serviceId: preparedService?.id || null, type: payload.type || 'state', revision: revisionRef.current, payload })), [preparedService?.id, workspaceId]);

  useEffect(() => {
    engineRef.current?.resetContext();
    return () => { if (recognitionSessionIdRef.current) releaseSpeechSession(recognitionSessionIdRef.current, recognitionRef.current); recognitionRef.current?.stop?.(); recognitionRef.current?.dispose?.(); recognitionRef.current = null; recognitionSessionIdRef.current = null; channelRef.current?.close?.(); };
  }, [activeWorkspace?.id]);

  useEffect(() => {
    let cancelled = false;
    if (!activeWorkspace?.id && !isLocalMode) return undefined;
    async function loadLibraries() {
      setLoading(true);
      const [serviceResult, songResult, hymnalResult, mediaResult, themeResult, translations] = await Promise.all([
        isLocalMode ? Promise.resolve({ data: { data: [] } }) : supabase.voiceServices.list({ page: 1, page_size: 50, status: 'draft,scheduled,ready,in_progress' }),
        isLocalMode ? Promise.resolve({ data: { data: [] } }) : supabase.voiceSongs.list({ page: 1, page_size: 50 }),
        isLocalMode ? Promise.resolve({ data: { data: [] } }) : supabase.voiceSongs.list({ page: 1, page_size: 50, type: 'hymn' }),
        isLocalMode ? Promise.resolve({ data: { data: [] } }) : supabase.voiceMedia.list({ page: 1, page_size: 50 }),
        isLocalMode ? Promise.resolve({ data: [] }) : supabase.voiceThemes.list(),
        loadTranslationList(''),
      ]);
      if (cancelled) return;
      setServices(listData(serviceResult)); setSongs(listData(songResult)); setHymns(listData(hymnalResult)); setMedia(listData(mediaResult));
      const themeList = listData(themeResult);
      setThemes(themeList); setActiveTheme(themeList.find(item => item.is_default) || themeList[0] || null);
      setTranslationList(translations.length ? translations : FREE_TRANSLATIONS); setLoading(false);
    }
    loadLibraries().catch(nextError => { if (!cancelled) { setLoading(false); setError(nextError.message || 'Could not load presentation libraries.'); } });
    return () => { cancelled = true; };
  }, [activeWorkspace?.id, isLocalMode]);

  useEffect(() => {
    const channel = createPresentationChannel(workspaceId, session?.id || 'local-operator');
    channelRef.current = channel;
    if (channel) channel.onmessage = ({ data }) => {
      if (!isCurrentPresentationMessage(data, { workspaceId, sessionId: session?.id || 'local-operator', revision: revisionRef.current })) return;
      const payload = data.payload || data;
      if (payload.type === 'clear') { setLiveContent(null); setOutputStatus('cleared'); }
      if (payload.type === 'blackout') { setLiveContent(null); setOutputStatus('blackout'); }
      if (payload.type === 'restore' && payload.content) { setLiveContent(payload.content); setOutputStatus('live'); }
      if (payload.type === 'live' && payload.content) { setLiveContent(payload.content); setOutputStatus('live'); }
    };
    return () => channel?.close?.();
  }, [session?.id, workspaceId]);

  useEffect(() => {
    if (!requestedServiceId || !services.length) return;
    const found = services.find(item => item.id === requestedServiceId);
    if (found) loadService(found);
  }, [requestedServiceId, services.length]);

  const ensureSession = useCallback(async (serviceId = preparedService?.id || null, start = false) => {
    if (sessionRef.current && ((serviceId && sessionRef.current.service_id === serviceId) || (!serviceId && !sessionRef.current.service_id))) return sessionRef.current;
    if (isLocalMode) {
      const local = { id: 'local-operator', service_id: serviceId, status: start ? 'live' : 'standby', output_status: start ? 'live' : 'standby', state_revision: 0 };
      sessionRef.current = local; setSession(local); return local;
    }
    const result = await supabase.voicePresentation.createSession({ service_id: serviceId || undefined, mode: serviceId ? 'scheduled' : 'ad_hoc', start });
    if (result.error) throw result.error;
    const next = result.data?.session;
    sessionRef.current = next; revisionRef.current = Number(next?.state_revision || 0); setSession(next);
    if (result.data?.state) { setQueue(result.data.state.queue || []); setLiveContent(result.data.state.live || null); setPreviewContent(result.data.state.preview || null); setOutputStatus(result.data.state.output_status || 'standby'); }
    return next;
  }, [isLocalMode, preparedService?.id]);

  async function loadService(service) {
    try {
      setError(''); setPreparedService(service); setQueue(service.items || []);
      if (isLocalMode) { await ensureSession(service.id, false); return; }
      const result = await supabase.voicePresentation.createSession({ service_id: service.id, mode: 'scheduled', start: false });
      if (result.error) throw result.error;
      const next = result.data?.session;
      sessionRef.current = next; revisionRef.current = Number(next?.state_revision || 0); setSession(next);
      setQueue(result.data?.state?.queue || service.items || []); setPreviewContent(result.data?.state?.preview || null); setLiveContent(result.data?.state?.live || null); setOutputStatus(result.data?.state?.output_status || 'standby');
      setNotice('Loaded ' + service.title + '. The audience remains unchanged until you select Send to Live.');
    } catch (nextError) { setError(nextError.message || 'Could not load this service.'); }
  }
  async function startIndependent() {
    try { setError(''); setPreparedService(null); setQueue([]); await ensureSession(null, true); setOutputStatus('standby'); setNotice('Independent presentation ready. Prepare an item and send it to the audience.'); }
    catch (nextError) { setError(nextError.message || 'Could not start an independent presentation.'); }
  }
  async function updatePresentationState(nextState) {
    const current = await ensureSession();
    const nextRevision = revisionRef.current;
    if (isLocalMode) { revisionRef.current += 1; return current; }
    const result = await supabase.voicePresentation.updateState(current.id, nextState, nextRevision);
    if (result.error) throw result.error;
    const updated = result.data?.session; revisionRef.current = Number(updated?.state_revision || nextRevision + 1); sessionRef.current = updated || current; setSession(updated || current); return updated || current;
  }
  async function sendToLive(content = previewContent) {
    if (!content) return;
    try {
      setError(''); await ensureSession(preparedService?.id || null, true);
      const liveSlide = isSongPresentation(content) ? audienceSongSlide(content) : content;
      await updatePresentationState({ preview: content, live: liveSlide, output_status: 'live', live_item_id: content.serviceItemId || null, current_item_id: content.serviceItemId || null, theme_id: activeTheme?.id || null, theme: activeTheme || null });
      setPreviewContent(content); setLiveContent(liveSlide); setOutputStatus('live'); setHistory(previous => [liveSlide, ...previous.filter(item => item.id !== liveSlide.id)].slice(0, 30)); publishChannel({ type: 'live', content: liveSlide, theme: activeTheme });
    } catch (nextError) { setError(nextError.message || 'Could not send content to the audience.'); }
  }
  async function clearOutput(status = 'cleared') {
    try { await updatePresentationState({ live: null, output_status: status }); setLiveContent(null); setOutputStatus(status); publishChannel({ type: status === 'blackout' ? 'blackout' : 'clear' }); }
    catch (nextError) { setError(nextError.message || 'Could not update audience output.'); }
  }
  async function restoreOutput() {
    const previous = history.find(item => item.id !== liveContent?.id);
    if (!previous) return;
    await sendToLive(previous); publishChannel({ type: 'restore', content: previous });
  }
  function exitAudienceFullscreen() {
    setAudienceFullscreenOpen(false);
    if (document.fullscreenElement) document.exitFullscreen?.().catch?.(() => {});
  }
  function selectSongSlide(index) {
    setPreviewContent(current => selectSongSlideContent(current, index));
  }
  async function movePresentationSlide(direction, commit = false) {
    const source = commit && liveContent?.arrangementSlides ? liveContent : previewContent;
    if (!source?.arrangementSlides && !isSongPresentation(source)) return;
    const slides = source.arrangementSlides || source.slides;
    const currentIndex = Number(source.slideIndex ?? source.selectedSlideIndex ?? 0);
    const nextIndex = Math.max(0, Math.min(slides.length - 1, currentIndex + direction));
    if (commit && liveContent?.arrangementSlides) {
      const wrapper = isSongPresentation(previewContent) ? previewContent : { ...previewContent, slides };
      const nextPreview = selectSongSlideContent(wrapper, nextIndex);
      setPreviewContent(nextPreview);
      await sendToLive(nextPreview);
    } else if (isSongPresentation(source)) {
      setPreviewContent(current => selectSongSlideContent(current, nextIndex));
    }
  }
  async function endPresentation() {
    try {
      if (session?.id && !isLocalMode) await supabase.voicePresentation.endSession(session.id);
      setOutputStatus('ended'); setLiveContent(null); setSession(previous => previous ? { ...previous, status: 'ended', output_status: 'ended' } : previous); publishChannel({ type: 'clear' });
    } catch (nextError) { setError(nextError.message || 'Could not end the presentation.'); }
  }
  async function loadScripture(referenceText) {
    const parsed = parseScriptureReferences(referenceText || '');
    const ref = parsed[0];
    if (!ref) { setError('Use a reference such as John 3:16 or Romans chapter 8.'); return; }
    try {
      setLoading(true); setError('');
      const response = await fetchVerseContent('', translation, ref.book, ref.chapter, ref.verseStart, ref.verseEnd || ref.verseStart);
      const content = { id: 'scripture-' + ref.book + '-' + ref.chapter + '-' + ref.verseStart, type: 'scripture', title: formatReference(ref), reference: formatReference(ref), translationName: translation.abbreviation || translation.name, text: response.text, verses: response.verses };
      setPreviewContent(content); setDetectedScripture(content.reference); setSourceTab('scriptures'); return content;
    } catch (nextError) { setError('Could not retrieve ' + formatReference(ref) + '. ' + nextError.message); }
    finally { setLoading(false); }
  }
  const moveScripture = async direction => {
    if (previewContent?.type !== 'scripture') return;
    const ref = parseScriptureReferences(previewContent.reference || '')[0];
    if (ref) await loadScripture(ref.book + ' ' + ref.chapter + ':' + Math.max(1, ref.verseStart + direction));
  };
  const moveLiveScripture = async direction => {
    const source = liveContent?.type === 'scripture' ? liveContent : previewContent?.type === 'scripture' ? previewContent : null;
    if (!source) return;
    const ref = parseScriptureReferences(source.reference || '')[0];
    if (!ref) return;
    const next = await loadScripture(ref.book + ' ' + ref.chapter + ':' + Math.max(1, ref.verseStart + direction));
    if (next) await sendToLive(next);
  };
  const startListening = useCallback(async () => {
    if (voiceListening) return;
    setVoiceError('');
    const sessionId = createSpeechSessionId('operator');
    const recognition = createSpeechProvider({
      provider: recognitionProvider,
      model: localVoiceModel,
      language: 'en-US',
      onStatus: (status, details = {}) => { if (status === 'listening') setVoiceListening(true); if (status === 'loading' || status === 'downloading') setNotice('Preparing local speech recognition…'); if (status === 'processing') setNotice('Processing speech locally…'); if (status === 'audio') setNotice('Microphone is active. Speak a full Bible reference such as John 3:16.'); if (status === 'no_result') setVoiceError(details.heardSound ? 'Audio was detected but no words were returned.' : 'No microphone sound was detected.'); },
      onInterim: text => setInterimTranscript(text),
      onFinal: async spoken => {
        setVoiceTranscript(previous => (previous + ' ' + spoken).trim()); setInterimTranscript('');
        const detected = engineRef.current.detect(spoken); const ref = detected.reference || parseScriptureReferences(spoken)[0];
        if (ref) { const label = formatReference(ref); setDetectedScripture(label); if (recognitionMode === 'automatic') await loadScripture(label); else setNotice('Detected ' + label + '. Review it in the editor, then choose Send to Live.'); }
        else setVoiceError('I heard “' + spoken + '”, but could not identify a Bible reference.');
      },
      onError: (value, details = {}) => {
        if (details.provider === 'whisper-local' && details.stage === 'transcription_failed') {
          setVoiceError('Whisper transcription error: ' + value + '. Restart listening after correcting the model configuration.');
          return;
        }
        if (details.fatal) { setVoiceListening(false); setVoiceError(value === 'not-allowed' ? 'Microphone permission was blocked for this site.' : 'Speech recognition error: ' + value); }
      },
    });
    claimSpeechSession(sessionId, recognition);
    if (!recognition.supported) { releaseSpeechSession(sessionId, recognition); setVoiceError('This recognition provider is unavailable. Use Voice settings to install Whisper or choose Browser recognition.'); return; }
    try { if (recognition.initialize) await recognition.initialize(); recognitionRef.current = recognition; recognitionSessionIdRef.current = sessionId; await recognition.start(); } catch (error) { releaseSpeechSession(sessionId, recognition); setVoiceError(error.message || 'Speech recognition could not start.'); }
  }, [localVoiceModel, recognitionMode, recognitionProvider, voiceListening]);
  function stopListening() { if (recognitionSessionIdRef.current) releaseSpeechSession(recognitionSessionIdRef.current, recognitionRef.current); recognitionRef.current?.stop?.(); recognitionRef.current?.dispose?.(); recognitionRef.current = null; recognitionSessionIdRef.current = null; setVoiceListening(false); setInterimTranscript(''); }
  const selectQueueItem = item => { const content = contentFromServiceItem(item); setPreviewContent(content); setNotice('Prepared ' + content.title + '. The audience is unchanged.'); };
  const visibleSongs = useMemo(() => { const value = query.trim().toLowerCase(); return songs.filter(item => !value || JSON.stringify(item).toLowerCase().includes(value)); }, [songs, query]);
  const visibleHymns = useMemo(() => { const value = query.trim().toLowerCase(); return hymns.filter(item => !value || JSON.stringify(item).toLowerCase().includes(value)); }, [hymns, query]);
  const visibleMedia = useMemo(() => { const value = query.trim().toLowerCase(); return media.filter(item => !value || JSON.stringify(item).toLowerCase().includes(value)); }, [media, query]);
  const sessionTitle = preparedService?.title || (session ? 'Independent presentation' : 'No presentation session');

  return <div className="font-sans flex h-screen min-h-[680px] overflow-hidden bg-[#08131F] text-[#E7EEF5]">
    <aside className="hidden w-[230px] shrink-0 flex-col border-r border-[#24384C] bg-[#111A25] lg:flex">
      <div className="border-b border-[#24384C] px-4 py-4"><ShemaBrand size="sm" /><p className="mt-2 text-[10px] uppercase tracking-[.22em] text-[#8198A9]">Voice workspace</p></div>
      <div className="border-b border-[#24384C] p-3"><WorkspaceSwitcher /></div>
      <nav className="flex-1 space-y-1 overflow-y-auto p-3"><p className="px-2 py-2 text-[10px] uppercase tracking-[.22em] text-[#71879A]">Shema Voice</p>{navItems.map(([href, icon, label]) => <Link key={href} to={href} className={'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm ' + (href === '/operator' ? 'bg-[#284B60] text-[#8BDCEC]' : 'text-[#AFC0CF] hover:bg-[#1D3042] hover:text-white')}><span className="w-5 text-center">{icon}</span>{label}</Link>)}<button type="button" onClick={() => signOut()} className="mt-8 flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm text-[#AFC0CF] hover:bg-[#301E27] hover:text-red-200">↪ Sign out</button></nav>
    </aside>
    <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
      <header className="flex shrink-0 flex-wrap items-center gap-3 border-b border-[#24384C] bg-[#0E1A27] px-4 py-3"><div className="min-w-0 flex-1"><p className="text-[10px] uppercase tracking-[.2em] text-[#83D6E8]">Shema Voice / Live Presentation</p><h1 className="truncate text-lg font-semibold text-white">{sessionTitle}</h1><p className="text-xs text-[#8EA5B6]">{preparedService ? 'Scheduled service' : session ? 'Independent presentation' : 'No service selected'}</p></div><span className="rounded-full border border-[#38576A] px-3 py-1 text-[10px] uppercase tracking-[.16em] text-[#9EDDEA]">{statusLabel(session, preparedService)}</span><button type="button" onClick={() => document.getElementById('service-loader')?.showModal?.()} className={BUTTON}>Load service</button><button type="button" onClick={startIndependent} className={PRIMARY}>Start independent</button><button type="button" onClick={() => { window.open(projectionUrl, 'shema-audience', 'width=1920,height=1080'); setProjectionOpen(true); }} className={BUTTON}>Open audience screen</button>{session && <button type="button" onClick={endPresentation} className="rounded-lg border border-red-900 px-3 py-2 text-xs font-semibold text-red-200 hover:bg-red-950/50">End presentation</button>}</header>
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#24384C] bg-[#0B1825] px-4 py-2 text-xs"><span className="text-[#9DB1C0]">{session ? 'Session ready · audience output is independent from editor preview' : 'No service selected. Load a prepared service or start an independent presentation.'}</span><span className="text-[#83D6E8]">{projectionOpen ? '● Audience window opened' : '○ Audience screen not connected'}</span></div>
      {error && <div className="flex shrink-0 items-center justify-between gap-3 border-b border-red-900 bg-red-950/50 px-4 py-2 text-sm text-red-200"><span>{error}</span><button type="button" onClick={() => setError('')}>×</button></div>}
      {notice && <div className="shrink-0 border-b border-[#28576A] bg-[#103445] px-4 py-2 text-xs text-[#B9EAF3]">{notice}</div>}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-hidden p-3 xl:grid-cols-[220px_minmax(380px,1fr)_minmax(390px,1.08fr)]">
        <section className={PANEL + ' flex min-h-0 flex-col overflow-hidden'}><div className="border-b border-[#294156] px-3 py-3"><p className="text-[10px] uppercase tracking-[.2em] text-[#83D6E8]">Content sources</p></div><div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2">{SOURCE_TABS.map(([key, icon, label]) => <button key={key} type="button" onClick={() => { setSourceTab(key); setQuery(''); }} className={'flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs ' + (sourceTab === key ? 'bg-[#28536A] text-[#9BE5F1]' : 'text-[#B1C2CE] hover:bg-[#1D3042]')}><span className="w-5 text-center">{icon}</span>{label}</button>)}</div><div className="border-t border-[#294156] p-3 text-[11px] text-[#8198A9]">Select content here without leaving the control room.</div></section>
        <section className={PANEL + ' flex min-h-0 flex-col overflow-hidden'}><div className="flex shrink-0 items-center justify-between border-b border-[#294156] px-3 py-3"><div><p className="text-[10px] uppercase tracking-[.2em] text-[#83D6E8]">Editor and preview</p><p className="mt-1 text-xs text-[#8198A9]">Prepare content without changing the audience.</p></div><button type="button" onClick={() => sendToLive()} disabled={!previewContent} className={PRIMARY}>Send to live →</button></div><div className="min-h-0 flex-1 overflow-y-auto p-3">
          {sourceTab === 'scriptures' && <div className="space-y-3"><div className="flex gap-2"><input className={INPUT} value={manualReference} onChange={event => setManualReference(event.target.value)} onKeyDown={event => event.key === 'Enter' && loadScripture(manualReference)} placeholder="Search Bible reference e.g. John 3:16" /><select className="w-24 rounded-lg border border-[#334E64] bg-[#0B1825] px-2 text-xs text-white" value={translation.id} onChange={event => setTranslation(translationList.find(item => item.id === event.target.value) || translation)}>{translationList.map(item => <option key={item.id} value={item.id}>{item.abbreviation}</option>)}</select></div><button type="button" onClick={() => loadScripture(manualReference)} className={PRIMARY}>Retrieve scripture</button><ContentPreview content={previewContent?.type === 'scripture' ? previewContent : null} emptyMessage="Select a scripture, song, hymn or media item to prepare your presentation." />{previewContent?.type === 'scripture' && <div className="flex items-center justify-center gap-2"><button type="button" onClick={() => moveScripture(-1)} className={BUTTON}>← Previous verse</button><span className="px-2 text-xs text-[#9DB1C0]">{previewContent.reference}</span><button type="button" onClick={() => moveScripture(1)} className={BUTTON}>Next verse →</button></div>}</div>}
          {sourceTab === 'queue' && <div className="space-y-3">{!preparedService ? <div className="rounded-xl border border-dashed border-[#36556A] p-6 text-center text-sm text-[#9DB1C0]">No service loaded. Use Load service or start an independent presentation.</div> : queue.length ? queue.map(item => <button key={item.id} type="button" onClick={() => selectQueueItem(item)} className="flex w-full items-center justify-between rounded-lg border border-[#294156] bg-[#0B1825] px-3 py-3 text-left hover:border-[#83D6E8]"><span><span className="block text-sm font-semibold text-white">{item.title}</span><span className="mt-1 block text-xs text-[#8198A9]">{item.item_type} · {item.duration_minutes || 0} min</span></span><span className="text-[#83D6E8]">Prepare →</span></button>) : <p className="text-sm text-[#9DB1C0]">This service has no prepared order yet.</p>}{previewContent && <ContentPreview content={isSongPresentation(previewContent) ? selectedSongSlide(previewContent) : previewContent} emptyMessage="" />}{isSongPresentation(previewContent) && <SongSectionPicker content={previewContent} liveContent={liveContent} onSelect={selectSongSlide} />}</div>}
          {['songs', 'hymns', 'media'].includes(sourceTab) && <div className="space-y-3"><input className={INPUT} value={query} onChange={event => setQuery(event.target.value)} placeholder={'Search ' + sourceTab + '…'} /><div className="space-y-2">{(sourceTab === 'songs' ? visibleSongs : sourceTab === 'hymns' ? visibleHymns : visibleMedia).slice(0, 30).map(item => { const content = sourceTab === 'media' ? contentFromMedia(item) : contentFromSong(item, sourceTab === 'hymns' ? 'hymn' : 'song'); return <button key={item.id} type="button" onClick={() => setPreviewContent(content)} className="flex w-full items-center justify-between rounded-lg border border-[#294156] bg-[#0B1825] px-3 py-3 text-left hover:border-[#83D6E8]"><span><span className="block text-sm font-semibold text-white">{content.title}</span><span className="mt-1 block text-xs text-[#8198A9]">{content.subtitle}</span></span><span className="text-[#83D6E8]">Select</span></button>; })}{!(sourceTab === 'songs' ? visibleSongs : sourceTab === 'hymns' ? visibleHymns : visibleMedia).length && <p className="rounded-lg border border-dashed border-[#36556A] p-6 text-center text-sm text-[#9DB1C0]">No {sourceTab} are available in this workspace yet.</p>}</div>{previewContent && <ContentPreview content={sourceTab === 'media' || !isSongPresentation(previewContent) ? previewContent : selectedSongSlide(previewContent)} emptyMessage="" />}{isSongPresentation(previewContent) && <SongSectionPicker content={previewContent} liveContent={liveContent} onSelect={selectSongSlide} />}</div>}
          {sourceTab === 'announcements' && <div className="space-y-3"><textarea className={INPUT + ' min-h-28'} value={announcementText} onChange={event => setAnnouncementText(event.target.value)} placeholder="Type an announcement for the audience…" /><button type="button" onClick={() => setPreviewContent({ id: 'announcement-' + Date.now(), type: 'announcement', title: 'Announcement', text: announcementText })} disabled={!announcementText.trim()} className={PRIMARY}>Prepare announcement</button><ContentPreview content={previewContent?.type === 'announcement' ? previewContent : null} emptyMessage="Prepare an announcement for the audience." /></div>}
          {sourceTab === 'slides' && <div className="space-y-3"><textarea className={INPUT + ' min-h-28'} value={slideText} onChange={event => setSlideText(event.target.value)} placeholder="Enter custom slide text…" /><button type="button" onClick={() => setPreviewContent({ id: 'slide-' + Date.now(), type: 'slide', title: 'Custom slide', text: slideText })} disabled={!slideText.trim()} className={PRIMARY}>Prepare custom slide</button><ContentPreview content={previewContent?.type === 'slide' ? previewContent : null} emptyMessage="Prepare a custom slide for the audience." /></div>}
          {sourceTab === 'countdown' && <div className="space-y-3"><label className="block text-xs text-[#AFC3D0]">Minutes<input className={INPUT + ' mt-2'} type="number" min="1" value={countdownMinutes} onChange={event => setCountdownMinutes(event.target.value)} /></label><button type="button" onClick={() => setPreviewContent({ id: 'countdown-' + Date.now(), type: 'countdown', title: 'Countdown', text: countdownMinutes + ':00' })} className={PRIMARY}>Prepare countdown</button><ContentPreview content={previewContent?.type === 'countdown' ? previewContent : null} emptyMessage="Prepare a countdown for the audience." /></div>}
          {sourceTab === 'history' && <div className="space-y-2">{history.length ? history.map(item => <button key={item.id} type="button" onClick={() => setPreviewContent(item)} className="w-full rounded-lg border border-[#294156] bg-[#0B1825] px-3 py-3 text-left"><p className="text-sm font-semibold text-white">{item.title}</p><p className="mt-1 text-xs text-[#8198A9]">{item.sectionLabel || item.reference || item.type}</p></button>) : <p className="rounded-lg border border-dashed border-[#36556A] p-6 text-center text-sm text-[#9DB1C0]">No presentation history yet.</p>}</div>}
          <div className="mt-4 border-t border-[#294156] pt-3"><div className="flex items-center justify-between"><p className="text-[10px] uppercase tracking-[.18em] text-[#83D6E8]">Voice recognition</p><span className={voiceListening ? 'text-emerald-300' : 'text-[#8198A9]'}>{voiceListening ? '● Listening' : '○ Microphone off'}</span></div><div className="mt-2 flex gap-2"><button type="button" onClick={voiceListening ? stopListening : startListening} className={voiceListening ? 'rounded-lg border border-red-800 bg-red-950/40 px-3 py-2 text-xs font-semibold text-red-200' : PRIMARY}>{voiceListening ? 'Stop listening' : 'Start listening'}</button><select className="rounded-lg border border-[#334E64] bg-[#0B1825] px-2 text-xs text-white" value={recognitionMode} onChange={event => setRecognitionMode(event.target.value)}><option value="manual">Manual confirmation</option><option value="automatic">Automatic presentation</option></select></div><div className="mt-2 rounded-lg bg-[#0B1825] p-3 text-xs"><p className="text-[#8198A9]">Transcript</p><p className="mt-1 min-h-5 text-[#DDEAF1]">{voiceTranscript || interimTranscript || 'Nothing detected yet.'}</p><p className="mt-2 text-[#8198A9]">Detected scripture</p><p className="mt-1 text-[#83D6E8]">{detectedScripture || '—'}</p>{voiceError && <p className="mt-2 text-red-200">{voiceError}</p>}</div></div>
        </div></section>
        <section className={PANEL + ' flex min-h-0 flex-col overflow-hidden'}><div className="flex shrink-0 items-center justify-between border-b border-[#294156] px-3 py-3"><div><p className="text-[10px] uppercase tracking-[.2em] text-[#83D6E8]">Audience output</p><p className="mt-1 text-xs text-[#8198A9]">{outputStatus === 'live' ? 'Live now' : outputStatus === 'blackout' ? 'Blackout' : 'Standby'}</p></div><span className="text-xs text-[#83D6E8]">{projectionOpen ? '● Connected' : '○ Standby'}</span></div><div className="min-h-0 flex-1 overflow-y-auto p-3"><AudiencePreview content={liveContent} outputStatus={outputStatus} theme={activeTheme} />{liveContent?.arrangementSlides?.length > 1 && <div className="mt-2 flex items-center justify-between gap-2"><button type="button" onClick={() => movePresentationSlide(-1, true)} className={BUTTON}>← Previous</button><span className="text-xs text-[#9DB1C0]">Slide {Number(liveContent.slideIndex) + 1} of {liveContent.arrangementSlides.length}</span><button type="button" onClick={() => movePresentationSlide(1, true)} className={BUTTON}>Next →</button></div>}<div className="mt-3 grid grid-cols-2 gap-2"><button type="button" onClick={() => clearOutput('cleared')} className={BUTTON}>Clear</button><button type="button" onClick={() => clearOutput('blackout')} className={BUTTON}>Blackout</button><button type="button" onClick={restoreOutput} className={BUTTON}>Restore</button><button type="button" onClick={() => setAudienceFullscreenOpen(true)} className={BUTTON}>Fullscreen</button></div><div className="mt-3 rounded-lg border border-[#294156] bg-[#0B1825] p-3"><label className="text-[10px] uppercase tracking-[.18em] text-[#8198A9]">Theme<select className={INPUT + ' mt-2'} value={activeTheme?.id || ''} onChange={event => { const chosen = themes.find(item => item.id === event.target.value); setActiveTheme(chosen || null); if (chosen) publishChannel({ type: 'theme', theme: chosen }); }}><option value="">Default theme</option>{themes.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label></div><div className="mt-3 rounded-lg border border-[#294156] bg-[#0B1825] p-3"><p className="text-[10px] uppercase tracking-[.18em] text-[#8198A9]">Session controls</p><div className="mt-2 flex gap-2"><button type="button" onClick={() => previewContent?.type === 'scripture' ? moveScripture(-1) : movePresentationSlide(-1, true)} className={BUTTON}>← Previous</button><button type="button" onClick={() => previewContent?.type === 'scripture' ? moveScripture(1) : movePresentationSlide(1, true)} className={BUTTON}>Next →</button></div><p className="mt-3 text-xs text-[#8198A9]">Audience output is committed only by Send to live. Editor changes remain private until then.</p></div></div></section>
      </div>
    </main>
      <AudienceFullscreen open={audienceFullscreenOpen} content={liveContent} outputStatus={outputStatus} theme={activeTheme} onExit={exitAudienceFullscreen} onPrevious={liveContent?.type === 'scripture' ? () => moveLiveScripture(-1) : liveContent?.arrangementSlides ? () => movePresentationSlide(-1, true) : undefined} onNext={liveContent?.type === 'scripture' ? () => moveLiveScripture(1) : liveContent?.arrangementSlides ? () => movePresentationSlide(1, true) : undefined} />
    <dialog id="service-loader" className="w-[min(560px,calc(100vw-2rem))] rounded-2xl border border-[#38556A] bg-[#101E2B] p-0 text-[#E7EEF5] backdrop:bg-black/70"><div className="border-b border-[#294156] px-5 py-4"><div className="flex items-center justify-between"><div><p className="text-[10px] uppercase tracking-[.2em] text-[#83D6E8]">Prepared services</p><h2 className="mt-1 text-lg font-semibold text-white">Load a service</h2></div><form method="dialog"><button className={BUTTON}>Close</button></form></div></div><div className="max-h-[60vh] space-y-2 overflow-y-auto p-5">{services.length ? services.map(service => <button key={service.id} type="button" onClick={() => { loadService(service); document.getElementById('service-loader')?.close(); }} className="flex w-full items-center justify-between rounded-lg border border-[#294156] bg-[#0B1825] px-3 py-3 text-left hover:border-[#83D6E8]"><span><span className="block font-semibold text-white">{service.title}</span><span className="mt-1 block text-xs text-[#8198A9]">{service.status} · {(service.items || []).length} prepared items</span></span><span className="text-[#83D6E8]">Load →</span></button>) : <p className="rounded-lg border border-dashed border-[#36556A] p-6 text-center text-sm text-[#9DB1C0]">No prepared services are available. Start an independent presentation instead.</p>}</div></dialog>
  </div>;
}
