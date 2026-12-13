import { env, pipeline } from '@huggingface/transformers';
import { buildWhisperTranscriptionOptions } from './whisperModelRegistry.js';

env.allowLocalModels = false;
env.allowRemoteModels = true;

let transcriber = null;
let loadedModel = '';

function send(type, payload = {}) { self.postMessage({ type, ...payload }); }

self.onmessage = async (event) => {
  const message = event.data || {};
  try {
      if (message.type === 'init') {
      const started = performance.now();
      if (!transcriber || loadedModel !== message.modelId) {
        send('status', { status: 'loading', stage: 'loading_transformers', modelId: message.modelId, generation: message.generation });
        try {
          send('status', { status: 'loading', stage: 'initializing_onnx', modelId: message.modelId, generation: message.generation });
          transcriber = await pipeline('automatic-speech-recognition', message.modelId, { device: message.device === 'webgpu' ? 'webgpu' : 'wasm', dtype: message.device === 'webgpu' ? 'fp32' : 'q8', progress_callback: (progress) => send('progress', { progress, generation: message.generation }) });
        } catch (error) {
          if (message.device !== 'webgpu' || !message.allowFallback) throw error;
          send('backend_fallback', { generation: message.generation, from: 'webgpu', stage: 'webgpu_failed_using_wasm', message: error?.message || String(error) });
          send('status', { status: 'loading', stage: 'initializing_wasm_cpu', modelId: message.modelId, generation: message.generation });
          transcriber = await pipeline('automatic-speech-recognition', message.modelId, { device: 'wasm', dtype: 'q8', progress_callback: (progress) => send('progress', { progress, generation: message.generation }) });
          message.device = 'wasm';
        }
        loadedModel = message.modelId;
      }
      send('ready', { generation: message.generation, modelId: loadedModel, device: message.device, stage: 'ready', initializationMs: Math.round(performance.now() - started) });
      return;
    }
    if (message.type === 'transcribe') {
      if (!transcriber) throw new Error('Whisper model is not initialized');
      const started = performance.now();
      const options = buildWhisperTranscriptionOptions(message.modelId || loadedModel, message.language);
      const result = await transcriber(message.audio, options);
      send('transcript', { generation: message.generation, id: message.id, text: String(result?.text || '').trim(), latencyMs: Math.round(performance.now() - started) });
      return;
    }
    if (message.type === 'dispose') {
      transcriber = null;
      loadedModel = '';
      close();
    }
  } catch (error) {
    const stage = message.type === 'init' ? 'initialization_failed' : 'transcription_failed';
    const rawMessage = error?.message || String(error);
    const messageText = /english-only model|cannot specify.*(?:task|language)/i.test(rawMessage)
      ? 'Whisper model configuration error: this English-only model must be transcribed without language or task parameters.'
      : rawMessage;
    send('error', { id: message.id, stage, message: messageText, detail: rawMessage, modelId: message.modelId || loadedModel, stack: error?.stack || '' });
  }
};
