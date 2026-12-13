import { assertSpeechProvider } from './speechProviderInterface.js';
import { VOSK_LOCAL_MODELS, VOSK_MODEL_CACHE_NAME, isLocalModelInstalled, markLocalModelInstalled } from './localVoiceStorage.js';
import { buildVoskGrammar } from './voskModelGrammar.js';

async function loadVoskAssets() {
  const [workerAsset, wasmAsset] = await Promise.all([
    import('@lichess-org/vosk-browser/dist/vosk.worker.js?url'),
    import('@lichess-org/vosk-browser/dist/vosk.wasm?url'),
  ]);
  return { workerUrl: workerAsset.default, wasmUrl: wasmAsset.default };
}

async function readResponseWithProgress(response, onProgress) {
  if (!response.ok) throw new Error(`Vosk model download failed (${response.status}).`);
  const total = Number(response.headers.get('content-length') || 0);
  if (!response.body?.getReader) {
    const blob = await response.blob();
    onProgress({ progress: 100, downloadedBytes: blob.size, totalBytes: total || blob.size });
    return blob;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let downloaded = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    downloaded += value.byteLength;
    onProgress({ progress: total ? (downloaded / total) * 100 : 0, downloadedBytes: downloaded, totalBytes: total });
  }
  return new Blob(chunks, { type: response.headers.get('content-type') || 'application/gzip' });
}

async function getCachedModel(model, onProgress) {
  if (typeof caches === 'undefined') return null;
  const cache = await caches.open(VOSK_MODEL_CACHE_NAME);
  const response = await cache.match(model.url);
  if (!response) return null;
  const blob = await response.blob();
  onProgress({ progress: 100, downloadedBytes: blob.size, totalBytes: blob.size, cached: true });
  return blob;
}

async function downloadAndCacheModel(model, onProgress, signal) {
  const cached = await getCachedModel(model, onProgress);
  if (cached) return cached;
  const response = await fetch(model.url, { mode: 'cors', signal });
  const blob = await readResponseWithProgress(response, onProgress);
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(VOSK_MODEL_CACHE_NAME);
      await cache.put(model.url, new Response(blob, { headers: { 'content-type': 'application/gzip' } }));
    } catch {
      // Recognition can continue if browser cache storage is unavailable.
    }
  }
  return blob;
}

export function createVoskLocalSpeechProvider({
  model = 'smallEnglish', microphoneId = 'default', allowDownload = false, profile = 'natural',
  onStatus = () => {}, onInterim = () => {}, onFinal = () => {}, onAlternative = () => {}, onError = () => {},
} = {}) {
  const modelInfo = VOSK_LOCAL_MODELS[model] || VOSK_LOCAL_MODELS.smallEnglish;
  const supported = typeof window !== 'undefined' && typeof Worker !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
  let state = 'idle';
  let activeDevice = 'wasm';
  let modelClient = null;
  let recognizer = null;
  let modelObjectUrl = '';
  let stream = null;
  let context = null;
  let processor = null;
  let mutedOutput = null;
  let lastTranscript = '';
  let downloadController = null;

  function setStatus(status, details = {}) {
    state = status;
    onStatus(status, { provider: 'vosk-local', modelId: modelInfo.id, modelLabel: modelInfo.label, local: true, backend: activeDevice, ...details });
  }

  function capabilities() {
    return { supported, provider: 'vosk-local', model: modelInfo.id, modelLabel: modelInfo.label, local: true, backend: activeDevice, continuous: true, interim: true, alternatives: false, profile };
  }

  async function initialize() {
    if (!supported) throw new Error('Vosk local recognition requires browser Worker and microphone support.');
    if (state === 'ready' || state === 'listening' || state === 'processing') return capabilities();
    if (!allowDownload && !isLocalModelInstalled(modelInfo.id)) throw new Error(`${modelInfo.label} is not installed. Open Voice settings and install it first.`);
    setStatus(isLocalModelInstalled(modelInfo.id) ? 'loading' : 'downloading', { stage: 'loading_vosk' });
    try {
      setStatus('downloading', { stage: 'downloading_model' });
      downloadController = new AbortController();
      const blob = await downloadAndCacheModel(modelInfo, (progress) => onStatus('download_progress', { provider: 'vosk-local', modelId: modelInfo.id, stage: 'downloading_model', ...progress }), downloadController.signal);
      downloadController = null;
      setStatus('loading', { stage: 'initializing_wasm' });
      const [{ createVoskClient }, assets] = await Promise.all([import('@lichess-org/vosk-browser'), loadVoskAssets()]);
      modelObjectUrl = URL.createObjectURL(blob);
      modelClient = await createVoskClient({ modelUrl: modelObjectUrl, wasmUrl: assets.wasmUrl, workerUrl: assets.workerUrl, logLevel: -1 });
      markLocalModelInstalled(modelInfo.id, { provider: 'vosk-local', backend: activeDevice, modelUrl: modelInfo.url, profile });
      setStatus('ready', { stage: 'ready' });
      return capabilities();
    } catch (error) {
      downloadController = null;
      setStatus('error', { stage: 'initialization_failed', message: error.message });
      onError(`Vosk model initialization failed: ${error.message}`, { fatal: true, provider: 'vosk-local', stage: 'initialization_failed' });
      throw error;
    }
  }

  function connectRecognizer(sampleRate) {
    if (!modelClient?.ready) throw new Error('Vosk model is not ready.');
    recognizer = new modelClient.KaldiRecognizer(sampleRate, buildVoskGrammar(profile));
    recognizer.on('partialresult', (message) => {
      const text = String(message?.result?.partial || '').trim();
      if (text) onInterim(text);
    });
    recognizer.on('result', (message) => {
      const text = String(message?.result?.text || '').trim();
      if (!text || text === lastTranscript) return;
      lastTranscript = text;
      const confidenceValues = (message?.result?.result || []).map((item) => Number(item.conf)).filter(Number.isFinite);
      const confidence = confidenceValues.length ? confidenceValues.reduce((sum, value) => sum + value, 0) / confidenceValues.length : 0;
      onFinal(text, confidence);
      onAlternative([{ transcript: text, confidence }], true);
      setStatus('listening', { latencyMs: 0 });
    });
    recognizer.on('error', (message) => onError(`Vosk recognition error: ${message?.error || 'unknown error'}`, { fatal: false, provider: 'vosk-local', stage: 'recognition' }));
  }

  async function start() {
    if (state === 'listening' || state === 'processing') return;
    await initialize();
    try {
      const audio = microphoneId === 'default'
        ? { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 }
        : { deviceId: { exact: microphoneId }, echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 };
      stream = await navigator.mediaDevices.getUserMedia({ audio });
      context = new AudioContext();
      await context.resume?.();
      connectRecognizer(context.sampleRate);
      const source = context.createMediaStreamSource(stream);
      processor = context.createScriptProcessor(4096, 1, 1);
      mutedOutput = context.createGain();
      mutedOutput.gain.value = 0;
      processor.onaudioprocess = (event) => {
        if (!recognizer || state === 'stopped') return;
        try { recognizer.acceptWaveform(event.inputBuffer); onStatus('input', { provider: 'vosk-local', level: 1, sampleRate: event.inputBuffer.sampleRate }); } catch (error) { onError(`Vosk audio processing failed: ${error.message}`, { fatal: true, provider: 'vosk-local', stage: 'audio_processing' }); }
      };
      source.connect(processor); processor.connect(mutedOutput); mutedOutput.connect(context.destination);
      setStatus('listening', { stage: 'listening', sampleRate: context.sampleRate });
    } catch (error) {
      onError(error?.name === 'NotAllowedError' ? 'Microphone permission was blocked.' : `Vosk microphone start failed: ${error.message}`, { fatal: true, provider: 'vosk-local', stage: 'microphone' });
      setStatus('error', { stage: 'microphone', message: error.message });
      throw error;
    }
  }

  function stop() {
    recognizer?.retrieveFinalResult?.();
    stream?.getTracks?.().forEach((track) => track.stop()); stream = null;
    processor?.disconnect?.(); mutedOutput?.disconnect?.(); processor = null; mutedOutput = null;
    context?.close?.().catch(() => {}); context = null;
    recognizer?.remove?.(); recognizer = null; lastTranscript = '';
    setStatus('stopped');
  }

  function reset() { stop(); setStatus('reset'); }
  function pause() { if (state === 'listening') setStatus('paused'); }
  function resume() { if (state === 'paused') setStatus('listening'); }
  function dispose() {
    downloadController?.abort?.(); downloadController = null;
    stop(); modelClient?.terminate?.(); modelClient = null;
    if (modelObjectUrl) URL.revokeObjectURL(modelObjectUrl);
    modelObjectUrl = '';
    state = 'disposed';
  }

  return assertSpeechProvider({ supported, capabilities, initialize, start, stop, pause, resume, reset, dispose, getStatus: () => state, getDevice: () => activeDevice, getModel: () => modelInfo });
}
