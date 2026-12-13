import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import ShemaBrand from '../components/ShemaBrand';
import Pagination from '../components/Pagination';

const ROLES = ['super_admin', 'org_admin', 'church_admin', 'branch_admin', 'pastor', 'sermon_editor', 'media_manager'];
const JOB_TYPES = ['summary', 'outline', 'key_points', 'reference_extract'];
const INPUT = 'w-full bg-[#0d1b2a] border border-[#243444] rounded-lg px-3 py-2.5 text-[#f5ead6] font-sans text-sm placeholder-[#3a4a5a] focus:outline-none focus:border-[#d4af37]';
const CARD = 'bg-[#101f2e] border border-[#1e3050] rounded-2xl';

function label(value) { return String(value || '').replaceAll('_', ' '); }
function dateLabel(value) { if (!value) return '—'; const date = new Date(String(value).replace(' ', 'T')); return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); }
function statusClass(status) {
  if (status === 'approved' || status === 'ready' || status === 'completed') return 'text-green-300 bg-green-950/50 border-green-900';
  if (status === 'rejected' || status === 'failed') return 'text-red-300 bg-red-950/50 border-red-900';
  return 'text-amber-300 bg-amber-950/50 border-amber-900';
}

export default function SermonStudioPage() {
  const { profile, activeWorkspace, church, branch, signOut } = useAuth();
  const navigate = useNavigate();
  const [sermons, setSermons] = useState([]);
  const [media, setMedia] = useState([]);
  const [transcripts, setTranscripts] = useState([]);
  const [outputs, setOutputs] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [transcriptText, setTranscriptText] = useState('');
  const [mediaForm, setMediaForm] = useState({ media_type: 'audio', file_name: '', mime_type: 'audio/webm', storage_url: '', duration_seconds: '', file_size_bytes: '', notes: '' });
  const [jobType, setJobType] = useState('summary');
  const [saving, setSaving] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordingText, setRecordingText] = useState('');
  const [recordingError, setRecordingError] = useState('');
  const mediaRecorderRef = useRef(null);
  const recognitionRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const recordingTextRef = useRef('');
  const recordingSecondsRef = useRef(0);
  const timerRef = useRef(null);
  const [notice, setNotice] = useState(null);
  const [page, setPage] = useState(1);
  const pageSize = 25;

  useEffect(() => { if (profile && !ROLES.includes(profile.role) && activeWorkspace?.type !== 'organisation') navigate('/operator', { replace: true }); }, [profile, navigate, activeWorkspace?.type]);

  async function load() {
    const results = await Promise.all([
      supabase.from('sermons').select('*').order('sermon_date', { ascending: false }).limit(250),
      supabase.from('sermon_media').select('*').order('created_at', { ascending: false }).limit(250),
      supabase.from('sermon_transcripts').select('*').order('created_at', { ascending: false }).limit(250),
      supabase.from('sermon_ai_outputs').select('*').order('created_at', { ascending: false }).limit(250),
      supabase.from('sermon_processing_jobs').select('*').order('created_at', { ascending: false }).limit(250),
    ]);
    const failed = results.find(item => item.error);
    if (failed) setNotice({ type: 'error', message: failed.error.message });
    const nextSermons = results[0].data || [];
    setSermons(nextSermons); setMedia(results[1].data || []); setTranscripts(results[2].data || []); setOutputs(results[3].data || []); setJobs(results[4].data || []);
    if (!selectedId && nextSermons[0]) setSelectedId(nextSermons[0].id);
    if (selectedId && !nextSermons.some(item => item.id === selectedId)) setSelectedId(nextSermons[0]?.id || '');
  }
  useEffect(() => { if (profile) load(); }, [profile?.id]);

  const selected = sermons.find(item => item.id === selectedId) || null;
  const selectedMedia = useMemo(() => media.filter(item => item.sermon_id === selectedId), [media, selectedId]);
  const selectedTranscripts = useMemo(() => transcripts.filter(item => item.sermon_id === selectedId), [transcripts, selectedId]);
  const selectedOutputs = useMemo(() => outputs.filter(item => item.sermon_id === selectedId), [outputs, selectedId]);
  const selectedJobs = useMemo(() => jobs.filter(item => item.sermon_id === selectedId), [jobs, selectedId]);
  const latestTranscript = selectedTranscripts[0];
  const pagedSermons = sermons.slice((page - 1) * pageSize, page * pageSize);
  useEffect(() => { setPage(1); }, [sermons.length]);

  useEffect(() => { recordingTextRef.current = recordingText; }, [recordingText]);

  function finishRecording() {
    clearInterval(timerRef.current); timerRef.current = null;
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    setRecording(false);
  }

  async function uploadRecording(blob, durationSeconds, transcript) {
    if (!selected) return;
    const fileName = `sermon-${selected.sermon_date || new Date().toISOString().slice(0, 10)}.webm`;
    const result = await supabase.sermons.uploadMedia(selected.id, blob, { fileName, durationSeconds });
    if (result.error) { setNotice({ type: 'error', message: result.error.message }); return; }
    if (transcript.trim()) {
      const transcriptResult = await supabase.from('sermon_transcripts').insert({ id: crypto.randomUUID(), sermon_id: selected.id, media_id: result.data?.id || null, church_id: selected.church_id, branch_id: selected.branch_id || branch?.id || null, transcript_text: transcript.trim(), language_code: 'en', source: 'local', status: 'draft' }).select().single();
      if (transcriptResult.error) setNotice({ type: 'error', message: transcriptResult.error.message });
      else setNotice({ type: 'success', message: 'Recording and transcript saved as drafts for review.' });
    } else setNotice({ type: 'success', message: 'Recording saved. Add or import a transcript before processing.' });
    await load();
  }

  async function startRecording() {
    if (!selected || recording) return;
    setRecordingError(''); setRecordingText(''); recordingTextRef.current = ''; setRecordingSeconds(0); recordingSecondsRef.current = 0; chunksRef.current = [];
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { setRecordingError('This browser does not support microphone recording. Use the upload field or paste a transcript instead.'); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm';
      const recorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = recorder;
      recorder.ondataavailable = event => { if (event.data.size) chunksRef.current.push(event.data); };
      recorder.onstop = async () => {
        const duration = recordingSecondsRef.current || 0;
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        finishRecording();
        await uploadRecording(blob, duration, recordingTextRef.current);
      };
      recorder.start(1000);
      setRecording(true);
      timerRef.current = setInterval(() => { recordingSecondsRef.current += 1; setRecordingSeconds(recordingSecondsRef.current); }, 1000);
      const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (Recognition) {
        const recognition = new Recognition();
        recognition.continuous = true; recognition.interimResults = true; recognition.lang = 'en-NG';
        recognition.onresult = event => {
          const text = Array.from(event.results).map(result => result[0]?.transcript || '').join(' ').replace(/\s+/g, ' ').trim();
          recordingTextRef.current = text; setRecordingText(text);
        };
        recognition.onerror = event => { if (event.error !== 'no-speech' && event.error !== 'aborted') setRecordingError(`Speech recognition: ${event.error}. The audio recording will continue.`); };
        recognition.start(); recognitionRef.current = recognition;
      } else setRecordingError('This browser can record audio but does not provide speech recognition. The recording will still be saved; add the transcript manually afterwards.');
    } catch (error) { setRecordingError(error.message || 'Microphone access was not granted.'); finishRecording(); }
  }

  function stopRecording() { if (mediaRecorderRef.current && recording) { mediaRecorderRef.current.stop(); mediaRecorderRef.current = null; } }

  async function uploadFile(event) {
    const file = event.target.files?.[0]; if (!file || !selected) return;
    setSaving(true); setNotice(null);
    const result = await supabase.sermons.uploadMedia(selected.id, file, { fileName: file.name, durationSeconds: 0 });
    if (result.error) setNotice({ type: 'error', message: result.error.message }); else { setNotice({ type: 'success', message: 'Media uploaded and attached to the sermon.' }); await load(); }
    setSaving(false); event.target.value = '';
  }

  async function transcribeMedia() {
    if (!selected || !selectedMedia.length) return;
    setTranscribing(true); setNotice(null);
    const result = await supabase.sermons.transcribe(selected.id, { media_id: selectedMedia[0].id });
    if (result.error) setNotice({ type: 'error', message: result.error.message }); else { setNotice({ type: 'success', message: 'Automatic transcription completed as a draft. Review it before approval.' }); await load(); }
    setTranscribing(false);
  }

  async function publishMedia(publicationStatus = 'published') {
    if (!selectedMedia.length) return;
    setPublishing(true); setNotice(null);
    const result = await supabase.from('sermon_media').update({ publication_status: publicationStatus }).eq('id', selectedMedia[0].id);
    if (result.error) setNotice({ type: 'error', message: result.error.message }); else { setNotice({ type: 'success', message: publicationStatus === 'published' ? 'Latest recording published to the congregation page.' : 'Recording returned to private.' }); await load(); }
    setPublishing(false);
  }

  async function saveMedia(event) {
    event.preventDefault(); if (!selected) return;
    setSaving(true); setNotice(null);
    const result = await supabase.from('sermon_media').insert({ id: crypto.randomUUID(), sermon_id: selected.id, church_id: selected.church_id, branch_id: selected.branch_id || branch?.id || null, ...mediaForm, duration_seconds: mediaForm.duration_seconds ? Number(mediaForm.duration_seconds) : null, file_size_bytes: mediaForm.file_size_bytes ? Number(mediaForm.file_size_bytes) : null, storage_url: mediaForm.storage_url || null, notes: mediaForm.notes || null, processing_status: 'ready' }).select().single();
    if (result.error) setNotice({ type: 'error', message: result.error.message }); else { setNotice({ type: 'success', message: 'Media record saved.' }); setMediaForm({ media_type: 'audio', file_name: '', mime_type: 'audio/webm', storage_url: '', duration_seconds: '', file_size_bytes: '', notes: '' }); await load(); }
    setSaving(false);
  }

  async function saveTranscript(event) {
    event.preventDefault(); if (!selected || !transcriptText.trim()) return;
    setSaving(true); setNotice(null);
    const result = await supabase.from('sermon_transcripts').insert({ id: crypto.randomUUID(), sermon_id: selected.id, media_id: selectedMedia[0]?.id || null, church_id: selected.church_id, branch_id: selected.branch_id || branch?.id || null, transcript_text: transcriptText.trim(), language_code: 'en', source: 'manual', status: 'draft' }).select().single();
    if (result.error) setNotice({ type: 'error', message: result.error.message }); else { setNotice({ type: 'success', message: 'Transcript draft saved.' }); setTranscriptText(''); await load(); }
    setSaving(false);
  }

  async function approveTranscript(item, status = 'approved') {
    const result = await supabase.from('sermon_transcripts').update({ status }).eq('id', item.id);
    if (result.error) setNotice({ type: 'error', message: result.error.message }); else { setNotice({ type: 'success', message: `Transcript ${status}.` }); await load(); }
  }

  async function processTranscript() {
    if (!selected || !latestTranscript) return;
    setProcessing(true); setNotice(null);
    const result = await supabase.sermons.process(selected.id, { transcript_id: latestTranscript.id, job_type: jobType });
    if (result.error) setNotice({ type: 'error', message: result.error.message }); else { setNotice({ type: 'success', message: `${label(jobType)} generated as a draft for review.` }); await load(); }
    setProcessing(false);
  }

  async function approveOutput(item, status = 'approved') {
    const result = await supabase.from('sermon_ai_outputs').update({ status }).eq('id', item.id);
    if (result.error) setNotice({ type: 'error', message: result.error.message }); else { setNotice({ type: 'success', message: `Generated ${label(item.output_type)} ${status}.` }); await load(); }
  }

  if (!profile) return <div className="min-h-screen bg-[#07111b] flex items-center justify-center"><ShemaBrand size="md" /></div>;
  return (
    <div className="min-h-screen bg-[#07111b] text-[#f5ead6]">
      <header className="bg-[#0b1825] border-b border-[#1e3050] px-6 py-3 flex items-center gap-4 sticky top-0 z-20"><ShemaBrand size="sm" /><span className="h-5 w-px bg-[#243444]" /><div><p className="font-serif text-[#f5ead6] text-lg">Sermon Studio</p><p className="text-[#5a6a7a] font-sans text-[10px] uppercase tracking-[0.2em]">Recording · transcript · processing · approval</p></div><div className="ml-auto flex items-center gap-4"><Link to="/dashboard" className="text-[#8191a2] hover:text-[#f5ead6] font-sans text-sm">Dashboard</Link><Link to="/sermon-review" className="text-[#8191a2] hover:text-[#f5ead6] font-sans text-sm">Review</Link><Link to="/archive" className="text-[#8191a2] hover:text-[#f5ead6] font-sans text-sm">Archive</Link><button onClick={signOut} className="text-[#8191a2] hover:text-red-300 font-sans text-sm">Sign out</button></div></header>
      <main className="max-w-[1550px] mx-auto p-5 lg:p-8 space-y-6">
        {notice && <div className={`rounded-xl border px-4 py-3 font-sans text-sm ${notice.type === 'error' ? 'border-red-900 bg-red-950/50 text-red-200' : 'border-green-900 bg-green-950/50 text-green-200'}`}>{notice.message}</div>}
        <div><p className="text-[#d4af37] font-sans text-[10px] uppercase tracking-[0.3em]">Content operations{church ? ` · ${church.name}` : ''}</p><h1 className="font-serif text-4xl mt-2">Prepare sermons for ministry</h1><p className="text-[#718397] font-sans text-sm mt-2 max-w-4xl">Keep the recording reference, transcript, generated material, and approval trail attached to the same sermon record. The first processor is local and deterministic; an AI provider can be added without changing the workflow or database structure.</p></div>
        <div className="grid gap-6 xl:grid-cols-[330px_1fr]">
          <section className={`${CARD} overflow-hidden`}><div className="px-5 py-4 border-b border-[#1e3050]"><h2 className="font-serif text-xl">Sermons</h2><p className="text-[#718397] font-sans text-xs mt-1">{sermons.length} session{sermons.length === 1 ? '' : 's'}</p></div><div className="max-h-[720px] overflow-y-auto">{pagedSermons.map(item => <button key={item.id} onClick={() => setSelectedId(item.id)} className={`w-full text-left px-5 py-4 border-b border-[#15283a] hover:bg-[#102133] ${selectedId === item.id ? 'bg-[#11283b] border-l-2 border-l-[#d4af37]' : 'border-l-2 border-l-transparent'}`}><div className="flex items-start justify-between gap-3"><p className="text-[#f5ead6] font-sans text-sm font-medium truncate">{item.title}</p><span className={`shrink-0 rounded-full border px-2 py-1 text-[9px] uppercase ${statusClass(item.status)}`}>{label(item.status)}</span></div><p className="text-[#8191a2] font-sans text-xs mt-2">{dateLabel(item.sermon_date)} · {item.preacher || 'No preacher assigned'}</p></button>)}{!sermons.length && <p className="px-5 py-12 text-center text-[#718397] font-sans text-sm">Create a sermon from the operator first.</p>}</div><Pagination page={page} pageSize={pageSize} total={sermons.length} onPage={setPage} label="sermons" /></section>
          <div className="space-y-6">{!selected ? <section className={`${CARD} p-10 text-center text-[#718397] font-serif italic`}>Select a sermon to open its studio.</section> : <>
            <section className={`${CARD} p-6`}><div className="flex flex-col md:flex-row md:items-start justify-between gap-4"><div><p className="text-[#d4af37] font-sans text-[10px] uppercase tracking-wider">Selected sermon</p><h2 className="font-serif text-2xl mt-1">{selected.title}</h2><p className="text-[#8191a2] font-sans text-xs mt-2">{dateLabel(selected.sermon_date)} · {selected.preacher || 'No preacher assigned'} · {selectedTranscripts.length} transcript{selectedTranscripts.length === 1 ? '' : 's'} · {selectedMedia.length} media record{selectedMedia.length === 1 ? '' : 's'}</p></div><Link to="/sermon-review" className="border border-[#243444] text-[#c8b89a] rounded-lg px-4 py-2 font-sans text-sm">Open approval review</Link></div></section>
            <section className={`${CARD} p-6`}><div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4"><div><p className="text-[#d4af37] font-sans text-[10px] uppercase tracking-wider">Live capture</p><h2 className="font-serif text-2xl mt-1">Record from the preaching microphone</h2><p className="text-[#718397] font-sans text-xs mt-2">The browser records the audio locally in memory, uploads it to the MySQL media store when stopped, and uses browser speech recognition when available.</p></div><div className="flex items-center gap-3">{!recording ? <button type="button" onClick={startRecording} className="bg-[#d4af37] text-[#07111b] rounded-lg px-4 py-2.5 font-sans font-semibold text-sm">Start recording</button> : <button type="button" onClick={stopRecording} className="bg-red-700 text-white rounded-lg px-4 py-2.5 font-sans font-semibold text-sm">Stop and save</button>}<label className="border border-[#243444] text-[#c8b89a] rounded-lg px-4 py-2.5 font-sans text-sm cursor-pointer">Upload file<input type="file" accept="audio/*,video/*" onChange={uploadFile} className="hidden" /></label></div></div>{recording && <p className="text-red-300 font-sans text-xs mt-4">● Recording {Math.floor(recordingSeconds / 60)}:{String(recordingSeconds % 60).padStart(2, '0')} · speak clearly into the selected microphone</p>}{recordingText && <p className="text-[#9aabbc] font-sans text-xs mt-3 max-h-24 overflow-hidden whitespace-pre-wrap">{recordingText}</p>}{recordingError && <p className="text-amber-300 font-sans text-xs mt-3">{recordingError}</p>}</section>
            <section className={`${CARD} p-6`}><div className="flex flex-col md:flex-row md:items-center justify-between gap-4"><div><p className="text-[#d4af37] font-sans text-[10px] uppercase tracking-wider">Automatic transcription</p><h2 className="font-serif text-2xl mt-1">Transcribe an uploaded recording</h2><p className="text-[#718397] font-sans text-xs mt-2">Uses the server-side transcription provider when configured. The transcript is always created as a draft for human approval.</p></div><button type="button" onClick={transcribeMedia} disabled={transcribing || !selectedMedia.length} className="bg-[#d4af37] text-[#07111b] rounded-lg px-4 py-2.5 font-sans font-semibold text-sm disabled:opacity-50">{transcribing ? 'Transcribing…' : 'Transcribe latest media'}</button></div>{!selectedMedia.length && <p className="text-[#718397] font-sans text-xs mt-3">Upload or record media first.</p>}</section>
            <section className={`${CARD} p-6`}><div className="flex flex-col md:flex-row md:items-center justify-between gap-4"><div><p className="text-[#d4af37] font-sans text-[10px] uppercase tracking-wider">Member publishing</p><h2 className="font-serif text-2xl mt-1">Publish approved media</h2><p className="text-[#718397] font-sans text-xs mt-2">Published recordings and approved transcripts become available on the church congregation page and the future member mobile API.</p></div><div className="flex gap-3"><button type="button" onClick={() => publishMedia('private')} disabled={publishing || !selectedMedia.length} className="border border-[#243444] text-[#c8b89a] rounded-lg px-4 py-2.5 font-sans text-sm disabled:opacity-50">Keep private</button><button type="button" onClick={() => publishMedia('published')} disabled={publishing || !selectedMedia.length} className="bg-[#d4af37] text-[#07111b] rounded-lg px-4 py-2.5 font-sans font-semibold text-sm disabled:opacity-50">{publishing ? 'Saving…' : 'Publish latest media'}</button></div></div>{selectedMedia[0] && <p className="text-[#8191a2] font-sans text-xs mt-3">Current status: <span className="text-[#c8b89a]">{label(selectedMedia[0].publication_status || 'private')}</span> · {selectedMedia[0].file_name || label(selectedMedia[0].media_type)}</p>}</section>
            <div className="grid gap-6 lg:grid-cols-2">
              <section className={`${CARD} p-6`}><div className="mb-4"><p className="text-[#d4af37] font-sans text-[10px] uppercase tracking-wider">Media register</p><h2 className="font-serif text-2xl mt-1">Recording and source media</h2><p className="text-[#718397] font-sans text-xs mt-2">Store the recording reference and processing state alongside the sermon. File storage can later point to local disk, object storage, or a mobile upload.</p></div><form onSubmit={saveMedia} className="space-y-3"><div className="grid gap-3 sm:grid-cols-2"><label className="text-[#c8b89a] font-sans text-xs">Media type<select className={`${INPUT} mt-1`} value={mediaForm.media_type} onChange={event => setMediaForm({ ...mediaForm, media_type: event.target.value })}><option value="audio">Audio</option><option value="video">Video</option><option value="document">Document</option><option value="image">Image</option></select></label><label className="text-[#c8b89a] font-sans text-xs">File name<input className={`${INPUT} mt-1`} value={mediaForm.file_name} onChange={event => setMediaForm({ ...mediaForm, file_name: event.target.value })} placeholder="Sunday-service.webm" /></label></div><div className="grid gap-3 sm:grid-cols-2"><label className="text-[#c8b89a] font-sans text-xs">MIME type<input className={`${INPUT} mt-1`} value={mediaForm.mime_type} onChange={event => setMediaForm({ ...mediaForm, mime_type: event.target.value })} /></label><label className="text-[#c8b89a] font-sans text-xs">Storage URL<input className={`${INPUT} mt-1`} value={mediaForm.storage_url} onChange={event => setMediaForm({ ...mediaForm, storage_url: event.target.value })} placeholder="Optional media location" /></label></div><div className="grid gap-3 sm:grid-cols-2"><label className="text-[#c8b89a] font-sans text-xs">Duration seconds<input type="number" min="0" className={`${INPUT} mt-1`} value={mediaForm.duration_seconds} onChange={event => setMediaForm({ ...mediaForm, duration_seconds: event.target.value })} /></label><label className="text-[#c8b89a] font-sans text-xs">File size bytes<input type="number" min="0" className={`${INPUT} mt-1`} value={mediaForm.file_size_bytes} onChange={event => setMediaForm({ ...mediaForm, file_size_bytes: event.target.value })} /></label></div><textarea className={`${INPUT} min-h-20`} value={mediaForm.notes} onChange={event => setMediaForm({ ...mediaForm, notes: event.target.value })} placeholder="Recording notes" /><button disabled={saving} className="bg-[#d4af37] text-[#07111b] rounded-lg px-4 py-2.5 font-sans font-semibold text-sm disabled:opacity-50">{saving ? 'Saving…' : 'Add media record'}</button></form><div className="mt-5 space-y-2">{selectedMedia.map(item => <div key={item.id} className="border border-[#1e3050] rounded-lg p-3"><div className="flex justify-between gap-3"><p className="text-[#f5ead6] font-sans text-sm">{item.file_name || label(item.media_type)}</p><span className={`rounded-full border px-2 py-1 text-[9px] uppercase ${statusClass(item.processing_status)}`}>{label(item.processing_status)}</span></div><p className="text-[#718397] font-sans text-xs mt-1">{item.mime_type || 'Unknown format'}{item.storage_url ? ` · ${item.storage_url}` : ''}</p></div>)}</div></section>
              <section className={`${CARD} p-6`}><div className="mb-4"><p className="text-[#d4af37] font-sans text-[10px] uppercase tracking-wider">Transcript workspace</p><h2 className="font-serif text-2xl mt-1">Capture or import the message</h2><p className="text-[#718397] font-sans text-xs mt-2">Save a transcript draft, then approve it before generated sermon material is used publicly.</p></div><form onSubmit={saveTranscript} className="space-y-3"><textarea className={`${INPUT} min-h-56`} value={transcriptText} onChange={event => setTranscriptText(event.target.value)} placeholder="Paste a transcript or type the sermon message here…" required /><button disabled={saving || !transcriptText.trim()} className="bg-[#d4af37] text-[#07111b] rounded-lg px-4 py-2.5 font-sans font-semibold text-sm disabled:opacity-50">{saving ? 'Saving…' : 'Save transcript draft'}</button></form><div className="mt-5 space-y-3">{selectedTranscripts.map(item => <div key={item.id} className="border border-[#1e3050] rounded-lg p-3"><div className="flex flex-wrap justify-between gap-3"><div><p className="text-[#f5ead6] font-sans text-sm">{item.source} transcript · {dateLabel(item.created_at)}</p><p className="text-[#718397] font-sans text-xs mt-1">{item.transcript_text.length.toLocaleString()} characters</p></div><span className={`rounded-full border px-2 py-1 text-[9px] uppercase ${statusClass(item.status)}`}>{label(item.status)}</span></div><p className="text-[#9aabbc] font-sans text-sm mt-3 max-h-24 overflow-hidden whitespace-pre-wrap">{item.transcript_text}</p>{item.status !== 'approved' && <button onClick={() => approveTranscript(item)} className="mt-3 border border-[#243444] text-[#c8b89a] rounded-lg px-3 py-1.5 font-sans text-xs">Approve transcript</button>}</div>)}{!selectedTranscripts.length && <p className="text-[#718397] font-sans text-sm">No transcript drafts yet.</p>}</div></section>
            </div>
            <section className={`${CARD} p-6`}><div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-5"><div><p className="text-[#d4af37] font-sans text-[10px] uppercase tracking-wider">Processing and review</p><h2 className="font-serif text-2xl mt-1">Generate ministry-ready material</h2><p className="text-[#718397] font-sans text-xs mt-2">Local processing is available now. Results remain drafts until an authorized reviewer approves them.</p></div><div className="flex gap-3"><select className={`${INPUT} w-52`} value={jobType} onChange={event => setJobType(event.target.value)}>{JOB_TYPES.map(type => <option key={type} value={type}>{label(type)}</option>)}</select><button onClick={processTranscript} disabled={processing || !latestTranscript} className="bg-[#d4af37] text-[#07111b] rounded-lg px-4 py-2.5 font-sans font-semibold text-sm disabled:opacity-50">{processing ? 'Processing…' : 'Run local processor'}</button></div></div><div className="grid gap-6 lg:grid-cols-2"><div><p className="text-[#718397] font-sans text-[10px] uppercase tracking-wider mb-3">Generated drafts</p>{selectedOutputs.map(item => <article key={item.id} className="border border-[#1e3050] rounded-lg p-4 mb-3"><div className="flex items-center justify-between gap-3"><h3 className="text-[#f5ead6] font-sans text-sm font-semibold">{label(item.output_type)}</h3><span className={`rounded-full border px-2 py-1 text-[9px] uppercase ${statusClass(item.status)}`}>{label(item.status)}</span></div><p className="text-[#c8b89a] font-sans text-sm mt-3 whitespace-pre-wrap leading-relaxed">{item.content}</p>{item.status !== 'approved' && <div className="flex gap-2 mt-4"><button onClick={() => approveOutput(item)} className="border border-green-900 text-green-300 rounded-lg px-3 py-1.5 font-sans text-xs">Approve</button><button onClick={() => approveOutput(item, 'rejected')} className="border border-red-900 text-red-300 rounded-lg px-3 py-1.5 font-sans text-xs">Reject</button></div>}</article>)}{!selectedOutputs.length && <p className="text-[#718397] font-sans text-sm">Run a processor against an existing transcript to create a draft.</p>}</div><div><p className="text-[#718397] font-sans text-[10px] uppercase tracking-wider mb-3">Processing history</p>{selectedJobs.map(item => <div key={item.id} className="border border-[#1e3050] rounded-lg p-3 mb-2 flex items-center justify-between gap-3"><div><p className="text-[#f5ead6] font-sans text-sm">{label(item.job_type)}</p><p className="text-[#718397] font-sans text-xs mt-1">{item.provider} processor · {dateLabel(item.created_at)}</p></div><span className={`rounded-full border px-2 py-1 text-[9px] uppercase ${statusClass(item.status)}`}>{label(item.status)}</span></div>)}{!selectedJobs.length && <p className="text-[#718397] font-sans text-sm">No processing jobs yet.</p>}</div></div></section>
          </>}</div>
        </div>
      </main>
    </div>
  );
}
