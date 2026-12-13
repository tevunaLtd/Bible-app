import assert from 'node:assert/strict';
import {
  WHISPER_MODEL_CAPABILITIES,
  buildWhisperTranscriptionOptions,
  buildWhisperTranscriptionOptionsFromCapabilities,
} from '../src/engine/voice/providers/whisperModelRegistry.js';

const englishModels = Object.keys(WHISPER_MODEL_CAPABILITIES);
for (const modelId of englishModels) {
  const options = buildWhisperTranscriptionOptions(modelId, 'en-US');
  assert.deepEqual(options, { return_timestamps: false }, `${modelId} must use default English-only generation`);
  assert.equal('language' in options, false, `${modelId} must not receive language`);
  assert.equal('task' in options, false, `${modelId} must not receive task`);
}

const multilingual = {
  id: 'future/multilingual-whisper',
  isEnglishOnly: false,
  isMultilingual: true,
  supportedLanguages: ['en', 'fr'],
  supportedGenerationParameters: ['language', 'task'],
};
assert.deepEqual(buildWhisperTranscriptionOptionsFromCapabilities(multilingual, 'fr'), {
  return_timestamps: false,
  language: 'fr',
  task: 'transcribe',
});

console.log(`Whisper model registry tests passed (${englishModels.length} English-only models + multilingual compatibility)`);
