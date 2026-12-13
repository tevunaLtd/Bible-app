import { createBrowserSpeechProvider } from './browserSpeechProvider.js';
import { createWhisperLocalSpeechProvider } from './whisperLocalSpeechProvider.js';
import { createVoskLocalSpeechProvider } from './voskLocalSpeechProvider.js';
import { getLocalVoiceSettings, isLocalModelInstalled, LOCAL_VOICE_MODELS } from './localVoiceStorage.js';

export function resolveSpeechProviderMode(mode = 'automatic') {
  const settings = getLocalVoiceSettings();
  if (mode !== 'automatic') return mode;
  const model = LOCAL_VOICE_MODELS[settings.model] || LOCAL_VOICE_MODELS.base;
  return isLocalModelInstalled(model.id) ? 'whisper' : 'browser';
}

export function createSpeechProvider({ provider = 'browser', model, ...options } = {}) {
  const settings = getLocalVoiceSettings();
  const mode = resolveSpeechProviderMode(provider);
  if (mode === 'whisper') return createWhisperLocalSpeechProvider({ ...options, model: model || settings.model, language: options.language || settings.language, device: options.device || settings.hardware || 'auto' });
  if (mode === 'vosk') return createVoskLocalSpeechProvider({ ...options, model: model || settings.voskModel, profile: options.profile || settings.voskProfile || 'natural' });
  if (mode === 'browser') return createBrowserSpeechProvider(options);
  throw new Error(`Unknown speech provider: ${mode}`);
}
