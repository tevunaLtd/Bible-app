import assert from 'node:assert/strict';
import { BIBLE_BOOKS } from '../src/engine/voice/scripture/bibleBookDictionary.js';
import { parseDirectScriptureReference } from '../src/engine/voice/scripture/referenceParser.js';
import { createShemaVoiceEngine } from '../src/engine/voice/ShemaVoiceEngine.js';
import { createRecognitionCorrectionStore } from '../src/engine/voice/scripture/recognitionCorrectionStore.js';

const cases = [
  ['a must chapter one this one', 'Amos', 1, 1],
  ['a moss chapter two first three', 'Amos', 2, 13],
  ['Roman chapter eight this fourteen', 'Romans', 8, 14],
  ['Easy kill chapter thirty-seven verse one', 'Ezekiel', 37, 1],
  ['Have a cook chapter one verse one', 'Habakkuk', 1, 1],
  ['Hebrew chapter one verse one', 'Hebrews', 1, 1],
  ['John chapter tree verse sixteen', 'John', 3, 16],
];

for (const [input, book, chapter, verse] of cases) {
  const result = createShemaVoiceEngine().detect(input);
  assert.equal(result.canonicalReference, `${book} ${chapter}:${verse}`, input);
  assert.equal(result.confidenceClass, 'medium', `${input} should require confirmation`);
  assert.equal(result.requiresConfirmation, true, `${input} must not auto-present`);
  assert.equal(result.diagnostics.rawTranscript, input, `${input} raw transcript is retained`);
  assert.ok(result.diagnostics.normalizedTranscript.includes(book.toLowerCase()), `${input} normalized book is visible`);
}

for (const book of BIBLE_BOOKS) {
  const result = parseDirectScriptureReference(`${book} 1:1`);
  assert.equal(result?.book, book, `canonical dictionary coverage: ${book}`);
}

for (const input of ['I almost missed the meeting.', 'The speaker almost finished.', 'We read the report yesterday.']) {
  const result = createShemaVoiceEngine().detect(input);
  assert.equal(result.type, 'no_match', `false positive: ${input}`);
}

const store = createRecognitionCorrectionStore({ scope: 'test', storageKey: `shema-test-corrections-${Date.now()}` });
store.confirm({ phrase: 'my unusual book', book: 'Amos' });
const learned = createShemaVoiceEngine({ correctionStore: store }).detect('my unusual book chapter one verse one');
assert.equal(learned.canonicalReference, 'Amos 1:1', 'confirmed corrections are reused');
store.reset();

console.log(`SV-005D phonetic intelligence tests passed (${cases.length} difficult references, ${BIBLE_BOOKS.length} canonical books, negative and learning cases)`);
