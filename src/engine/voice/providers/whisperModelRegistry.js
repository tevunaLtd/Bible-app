/**
 * Whisper model capabilities used by both the browser worker and UI/provider
 * configuration. Keep generation options derived from this registry rather
 * than from the screen that started recognition.
 */
export const WHISPER_MODEL_CAPABILITIES = Object.freeze({
  'Xenova/whisper-tiny.en': Object.freeze({
    id: 'Xenova/whisper-tiny.en',
    label: 'Whisper Tiny English',
    isEnglishOnly: true,
    isMultilingual: false,
    supportedLanguages: Object.freeze(['en']),
    supportedGenerationParameters: Object.freeze([]),
    supportedExecutionBackends: Object.freeze(['webgpu', 'wasm']),
  }),
  'Xenova/whisper-base.en': Object.freeze({
    id: 'Xenova/whisper-base.en',
    label: 'Whisper Base English',
    isEnglishOnly: true,
    isMultilingual: false,
    supportedLanguages: Object.freeze(['en']),
    supportedGenerationParameters: Object.freeze([]),
    supportedExecutionBackends: Object.freeze(['webgpu', 'wasm']),
  }),
  'Xenova/whisper-small.en': Object.freeze({
    id: 'Xenova/whisper-small.en',
    label: 'Whisper Small English',
    isEnglishOnly: true,
    isMultilingual: false,
    supportedLanguages: Object.freeze(['en']),
    supportedGenerationParameters: Object.freeze([]),
    supportedExecutionBackends: Object.freeze(['webgpu', 'wasm']),
  }),
});

export function getWhisperModelCapabilities(modelId) {
  return WHISPER_MODEL_CAPABILITIES[modelId] || null;
}

/**
 * Build only generation parameters supported by the selected model.
 * English-only Whisper checkpoints must receive neither `language` nor `task`.
 */
export function buildWhisperTranscriptionOptions(modelId, requestedLanguage) {
  return buildWhisperTranscriptionOptionsFromCapabilities(getWhisperModelCapabilities(modelId), requestedLanguage);
}

export function buildWhisperTranscriptionOptionsFromCapabilities(capabilities, requestedLanguage) {
  const options = { return_timestamps: false };
  if (!capabilities) return options;

  const supported = new Set(capabilities.supportedGenerationParameters);
  if (capabilities.isMultilingual && supported.has('language') && requestedLanguage) {
    options.language = requestedLanguage;
  }
  if (capabilities.isMultilingual && supported.has('task')) {
    options.task = 'transcribe';
  }
  return options;
}
