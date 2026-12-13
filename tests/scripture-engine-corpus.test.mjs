import assert from 'node:assert/strict';
import { parseDirectScriptureReference, parseScriptureReferences } from '../src/engine/voice/scripture/referenceParser.js';
import { parseVoiceCommand } from '../src/engine/voice/commands/voiceCommandParser.js';
import { createShemaVoiceEngine } from '../src/engine/voice/ShemaVoiceEngine.js';
import { NEGATIVE_CASES, POSITIVE_CASES, SPECIAL_CASES } from './fixtures/scripture-recognition-corpus.mjs';

let passed = 0;
for (const testCase of [...POSITIVE_CASES, ...SPECIAL_CASES]) {
  const result = parseDirectScriptureReference(testCase.input);
  assert.ok(result, `No reference detected: ${testCase.input}`);
  assert.equal(result.book, testCase.book, testCase.input);
  assert.equal(result.chapter, testCase.chapter, testCase.input);
  assert.equal(result.verseStart, testCase.verseStart, testCase.input);
  assert.equal(result.verseEnd, testCase.verseEnd, testCase.input);
  passed += 1;
}
for (const input of NEGATIVE_CASES) {
  if (/^(next verse|switch to)/i.test(input)) continue;
  assert.equal(parseScriptureReferences(input).length, 0, `False positive: ${input}`);
  passed += 1;
}

const engine = createShemaVoiceEngine();
assert.equal(engine.detect('next verse').type, 'navigation_command'); passed += 1;
assert.equal(engine.detect('switch to King James Version').type, 'translation_command'); passed += 1;
assert.equal(engine.detect('verse fourteen to seventeen').type, 'incomplete_reference'); passed += 1;
assert.equal(parseVoiceCommand('read from verse five').action, 'readFromVerse'); passed += 1;

console.log(`scripture engine corpus passed (${passed} assertions; ${POSITIVE_CASES.length + SPECIAL_CASES.length} positive cases, ${NEGATIVE_CASES.length} negative cases)`);
