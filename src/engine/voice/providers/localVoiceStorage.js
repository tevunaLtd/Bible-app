import { WHISPER_MODEL_CAPABILITIES } from './whisperModelRegistry.js';

export const LOCAL_VOICE_SETTINGS_KEY = 'shema_voice_local_recognition_v1';
export const VOSK_MODEL_CACHE_NAME = 'shema-vosk-models-v1';
export const VOSK_LOCAL_MODELS = Object.freeze({
  smallEnglish: Object.freeze({
    id: 'vosk-model-small-en-us-0.15',
    label: 'Vosk Small English',
    size: '~40 MB',
    language: 'en-US',
    license: 'Apache-2.0',
    url: 'https://fiddle-app.github.io/voice-models/vosk-model-small-en-us-0.15.tar.gz',
    tier: 'small',
  }),
});

export const LOCAL_VOICE_MODELS = Object.freeze({
  tiny: Object.freeze({ ...WHISPER_MODEL_CAPABILITIES['Xenova/whisper-tiny.en'], size: '75–150 MB', tier: 'tiny' }),
  base: Object.freeze({ ...WHISPER_MODEL_CAPABILITIES['Xenova/whisper-base.en'], size: '150–300 MB', tier: 'base' }),
  small: Object.freeze({ ...WHISPER_MODEL_CAPABILITIES['Xenova/whisper-small.en'], size: '500–900 MB', tier: 'small' }),
});

export const DEFAULT_LOCAL_VOICE_SETTINGS = Object.freeze({
  provider: 'automatic',
  model: 'base',
  language: 'en',
  hardware: 'auto',
  installedModels: {},
  voskModel: 'smallEnglish',
  voskProfile: 'natural',
});

export function getLocalVoiceSettings() {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_LOCAL_VOICE_SETTINGS, installedModels: {} };
  try {
    const value = JSON.parse(localStorage.getItem(LOCAL_VOICE_SETTINGS_KEY) || '{}');
    return { ...DEFAULT_LOCAL_VOICE_SETTINGS, ...value, installedModels: { ...(value.installedModels || {}) } };
  } catch {
    return { ...DEFAULT_LOCAL_VOICE_SETTINGS, installedModels: {} };
  }
}

export function saveLocalVoiceSettings(patch = {}) {
  const next = { ...getLocalVoiceSettings(), ...patch };
  if (typeof localStorage !== 'undefined') localStorage.setItem(LOCAL_VOICE_SETTINGS_KEY, JSON.stringify(next));
  return next;
}

export function markLocalModelInstalled(model, details = {}) {
  const settings = getLocalVoiceSettings();
  return saveLocalVoiceSettings({ installedModels: { ...settings.installedModels, [model]: { installedAt: new Date().toISOString(), ...details } } });
}

export function removeLocalModelRecord(model) {
  const settings = getLocalVoiceSettings();
  const installedModels = { ...settings.installedModels };
  delete installedModels[model];
  return saveLocalVoiceSettings({ installedModels });
}

export function isLocalModelInstalled(model) {
  return Boolean(getLocalVoiceSettings().installedModels?.[model]);
}

export async function clearLocalModelCache(modelId) {
  removeLocalModelRecord(modelId);
  if (typeof caches === 'undefined') return;
  try {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => /transformers/i.test(name)).map(async (name) => {
      const cache = await caches.open(name);
      const requests = await cache.keys();
      await Promise.all(requests.filter((request) => request.url.includes(encodeURIComponent(modelId)) || request.url.includes(modelId)).map((request) => cache.delete(request)));
    }));
  } catch {
    // Cache eviction is best effort; the readiness record is always removed.
  }
}

export async function clearVoskModelCache(model = VOSK_LOCAL_MODELS.smallEnglish) {
  removeLocalModelRecord(model.id);
  if (typeof caches === 'undefined') return;
  try {
    const cache = await caches.open(VOSK_MODEL_CACHE_NAME);
    await cache.delete(model.url);
  } catch {
    // Cache eviction is best effort; the readiness record is always removed.
  }
}
