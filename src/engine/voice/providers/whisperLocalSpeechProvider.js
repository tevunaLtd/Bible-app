import { assertSpeechProvider } from './speechProviderInterface.js';
import { LOCAL_VOICE_MODELS, isLocalModelInstalled, markLocalModelInstalled } from './localVoiceStorage.js';
import { MODEL_SAMPLE_RATE, createAdaptiveSpeechSegmenter, resampleAudio } from './audioSegmentation.js';

export function createWhisperLocalSpeechProvider({
  model = 'base', language = 'en', microphoneId = 'default', device = 'auto',
  allowDownload = false,
  segmentation = {},
  onStatus = () => {}, onInterim = () => {}, onFinal = () => {}, onAlternative = () => {}, onError = () => {},
} = {}) {
  const modelInfo = LOCAL_VOICE_MODELS[model] || LOCAL_VOICE_MODELS.base;
  const supported = typeof window !== 'undefined' && typeof Worker !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
  let worker = null; let stream = null; let context = null; let processor = null; let mutedOutput = null;
  let state = 'idle'; let sequence = 0; let generation = 0; let processing = false; let queue = []; let droppedSegments = 0; let totalSegments = 0; let segmenter = createAdaptiveSpeechSegmenter(segmentation);
  let readyPromise = null; let resolveReady = null; let rejectReady = null; let activeDevice = 'wasm';
  let lastTranscript = ''; let lastTranscriptAt = 0;

  function capabilities() {
    return { supported, provider: 'whisper-local', model: modelInfo.id, modelLabel: modelInfo.label, sampleRate: MODEL_SAMPLE_RATE, local: true, webgpu: typeof navigator !== 'undefined' && Boolean(navigator.gpu), continuous: true, interim: false, alternatives: false };
  }
  function setStatus(next, details = {}) { state = next; onStatus(next, { provider: 'whisper-local', modelId: modelInfo.id, ...details }); }
  function isCurrent(run) { return run === generation && state !== 'stopped' && state !== 'reset' && state !== 'disposed'; }
  function ensureWorker() {
    if (worker) return worker;
    worker = new Worker(new URL('./whisperLocalWorker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (event) => {
      const message = event.data || {};
      if (message.generation && message.generation !== generation) return;
      if (message.type === 'progress') { onStatus('download_progress', { ...(message.progress || {}), stage: 'downloading_model' }); return; }
      if (message.type === 'status') { setStatus(message.status, message); return; }
      if (message.type === 'ready') { activeDevice = message.device || activeDevice; markLocalModelInstalled(modelInfo.id, { device: activeDevice }); setStatus('ready', message); resolveReady?.(message); resolveReady = null; rejectReady = null; return; }
    if (message.type === 'transcript') { processing = false; if (!isCurrent(message.generation)) return; const text = message.text?.trim(); if (text) { const now = Date.now(); const duplicate = text.toLowerCase() === lastTranscript.toLowerCase() && now - lastTranscriptAt < 3500; if (!duplicate) { lastTranscript = text; lastTranscriptAt = now; onFinal(text, 0); onAlternative([{ transcript: text, confidence: 0 }], true); } } onStatus('listening', { latencyMs: message.latencyMs, queueLength: queue.length, droppedSegments }); processQueue(); return; }
      if (message.type === 'backend_fallback') { activeDevice = 'wasm'; onStatus('backend_fallback', message); return; }
      if (message.type === 'error') { processing = false; const error = message.message || 'Whisper failed'; if (rejectReady) { rejectReady(new Error(error)); resolveReady = null; rejectReady = null; } onError(error, { fatal: false, provider: 'whisper-local', stage: message.stage || 'error', stack: message.stack || '' }); setStatus('error', { message: error, stage: message.stage || 'error' }); processQueue(); }
    };
    worker.onerror = (error) => { const message = error?.message || 'Whisper worker failed'; rejectReady?.(new Error(message)); resolveReady = null; rejectReady = null; onError(message, { fatal: true, provider: 'whisper-local', stage: 'worker_failed' }); setStatus('error', { message, stage: 'worker_failed' }); };
    return worker;
  }
  async function initialize() {
    if (!supported) { const error = new Error('Local Whisper requires a browser Worker and microphone access.'); onError(error.message, { fatal: true }); throw error; }
    if (state === 'ready' || state === 'listening' || state === 'paused') return capabilities();
    if (!allowDownload && !isLocalModelInstalled(modelInfo.id)) throw new Error(`${modelInfo.label} is not installed. Open Voice settings and install it first.`);
    ensureWorker(); setStatus(isLocalModelInstalled(modelInfo.id) ? 'loading' : 'downloading', { modelId: modelInfo.id, modelSize: modelInfo.size });
    readyPromise = new Promise((resolve, reject) => { resolveReady = resolve; rejectReady = reject; });
    const run = ++generation;
    const hasGpu = device === 'webgpu' || (device === 'auto' && typeof navigator !== 'undefined' && Boolean(navigator.gpu));
    worker.postMessage({ type: 'init', generation: run, modelId: modelInfo.id, device: hasGpu ? 'webgpu' : 'wasm', allowFallback: device === 'auto' });
    return readyPromise;
  }
  function flushSegment() {
    const audio = segmenter.flush();
    if (!audio || audio.length < MODEL_SAMPLE_RATE * 0.25) return;
    totalSegments += 1;
    queue.push(audio);
    if (queue.length > 3) { queue.shift(); droppedSegments += 1; onStatus('backpressure', { queueLength: queue.length, droppedSegments, recommendation: 'Use Whisper Tiny or CPU mode if this continues.' }); }
    processQueue();
  }
  function processQueue() {
    if (processing || !queue.length || !worker || state === 'paused') return;
    processing = true; setStatus('processing', { queueLength: queue.length, droppedSegments, totalSegments }); const audio = queue.shift(); worker.postMessage({ type: 'transcribe', generation, id: ++sequence, modelId: modelInfo.id, audio, language: modelInfo.isMultilingual ? language : undefined }, [audio.buffer]);
  }
  function handleAudio(event) {
    if (!stream || state === 'paused') return;
    const input = event.inputBuffer.getChannelData(0); const samples = resampleAudio(input, context.sampleRate); const result = segmenter.push(samples); onStatus('input', { level: result.level, threshold: result.threshold, noiseFloor: result.noiseFloor });
    for (const audio of result.segments) { totalSegments += 1; queue.push(audio); if (queue.length > 3) { queue.shift(); droppedSegments += 1; onStatus('backpressure', { queueLength: queue.length, droppedSegments, recommendation: 'Use Whisper Tiny or CPU mode if this continues.' }); } }
    processQueue();
  }
  async function start() {
    if (state === 'listening' || state === 'processing') return;
    generation += 1; segmenter = createAdaptiveSpeechSegmenter(segmentation); queue = []; droppedSegments = 0; totalSegments = 0; lastTranscript = ''; lastTranscriptAt = 0;
    await initialize();
    try {
      const audio = microphoneId === 'default' ? { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } : { deviceId: { exact: microphoneId }, echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 };
      stream = await navigator.mediaDevices.getUserMedia({ audio });
      context = new AudioContext(); await context.resume?.();
      const source = context.createMediaStreamSource(stream); processor = context.createScriptProcessor(4096, 1, 1); mutedOutput = context.createGain(); mutedOutput.gain.value = 0;
      processor.onaudioprocess = handleAudio; source.connect(processor); processor.connect(mutedOutput); mutedOutput.connect(context.destination);
      setStatus('listening');
    } catch (error) { onError(error?.name === 'NotAllowedError' ? 'Microphone permission was blocked.' : error.message, { fatal: true }); setStatus('error', { message: error.message }); throw error; }
  }
  function stop() { generation += 1; rejectReady?.(new Error('Recognition stopped before initialization completed.')); resolveReady = null; rejectReady = null; readyPromise = null; queue = []; processing = false; segmenter.reset(); stream?.getTracks?.().forEach((track) => track.stop()); stream = null; processor?.disconnect?.(); mutedOutput?.disconnect?.(); processor = null; mutedOutput = null; context?.close?.().catch(() => {}); context = null; setStatus('stopped'); }
  function pause() { if (state === 'listening' || state === 'processing') setStatus('paused'); }
  function resume() { if (state === 'paused') setStatus('listening'); processQueue(); }
  function reset() { generation += 1; stop(); segmenter.reset(); lastTranscript = ''; lastTranscriptAt = 0; setStatus('reset'); }
  function dispose() { generation += 1; rejectReady?.(new Error('Whisper installation cancelled.')); resolveReady = null; rejectReady = null; readyPromise = null; state = 'disposed'; stream?.getTracks?.().forEach((track) => track.stop()); worker?.postMessage({ type: 'dispose' }); worker?.terminate?.(); worker = null; context?.close?.().catch(() => {}); context = null; }
  return assertSpeechProvider({ supported, capabilities, initialize, start, stop, pause, resume, reset, dispose, getStatus: () => state, getDevice: () => activeDevice, getModel: () => modelInfo, getDiagnostics: () => ({ provider: 'whisper-local', model: modelInfo.id, backend: activeDevice, status: state, queueLength: queue.length, droppedSegments, totalSegments }) });
}
