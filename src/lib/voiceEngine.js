// Backward-compatible facade for existing Shema Voice pages. New code should
// import from ../engine/voice/index.js directly.
export {
  parseScriptureReferences,
  parseDirectScriptureReference,
  parseRelativeVerseRange,
  formatDetectedReference,
} from '../engine/voice/scripture/referenceParser.js';
export { normaliseSpokenNumbers } from '../engine/voice/transcription/spokenNumberParser.js';
export { BIBLICAL_PHONETIC_DICTIONARY, correctBiblicalBookNames, rankBibleBookCandidates } from '../engine/voice/scripture/phoneticBookMatcher.js';
export { createRecognitionCorrectionStore } from '../engine/voice/scripture/recognitionCorrectionStore.js';
export { createBrowserSpeechProvider as createSpeechRecognitionSession } from '../engine/voice/providers/browserSpeechProvider.js';
export { createSpeechProvider } from '../engine/voice/providers/providerFactory.js';
export { getLocalVoiceSettings, saveLocalVoiceSettings, markLocalModelInstalled, removeLocalModelRecord, clearLocalModelCache, clearVoskModelCache, isLocalModelInstalled, LOCAL_VOICE_MODELS, VOSK_LOCAL_MODELS } from '../engine/voice/providers/localVoiceStorage.js';
export { VOSK_SCRIPTURE_GRAMMAR, buildVoskGrammar } from '../engine/voice/providers/voskModelGrammar.js';
export { WHISPER_MODEL_CAPABILITIES, getWhisperModelCapabilities, buildWhisperTranscriptionOptions, buildWhisperTranscriptionOptionsFromCapabilities } from '../engine/voice/providers/whisperModelRegistry.js';
export { createSpeechSessionId, claimSpeechSession, isSpeechSessionCurrent, releaseSpeechSession, invalidateSpeechSessions } from '../engine/voice/providers/speechSessionRegistry.js';
export { createShemaVoiceEngine } from '../engine/voice/ShemaVoiceEngine.js';
