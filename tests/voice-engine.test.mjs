import assert from 'node:assert/strict';
import { parseDirectScriptureReference, parseRelativeVerseRange, parseScriptureReferences } from '../src/lib/voiceEngine.js';

const cases = [
  ['John chapter three verse sixteen', 'John', 3, 16, 16],
  ['John chapter one, verse one.', 'John', 1, 1, 1],
  ['John Chapter TV, verse 16.', 'John', 3, 16, 16],
  ['John three sixteen', 'John', 3, 16, 16],
  ['First Corinthians thirteen four', '1 Corinthians', 13, 4, 4],
  ['Second Timothy chapter three verse sixteen', '2 Timothy', 3, 16, 16],
  ['Psalm twenty-three', 'Psalms', 23, 1, null],
  ['Psalms twenty-three verse one', 'Psalms', 23, 1, 1],
  ['Romans eight fourteen to seventeen', 'Romans', 8, 14, 17],
  ['Romans eight from verse fourteen to seventeen', 'Romans', 8, 14, 17],
  ['John chapter three from verse sixteen to the end', 'John', 3, 16, null],
  ['Hebrews twelve twenty-two', 'Hebrews', 12, 22, 22],
  ['Let us open our Bibles to Genesis chapter one verse one', 'Genesis', 1, 1, 1],
  ['John 3:16', 'John', 3, 16, 16],
  ['1 Cor 13:4-7', '1 Corinthians', 13, 4, 7],
];

for (const [input, book, chapter, verseStart, verseEnd] of cases) {
  const result = parseDirectScriptureReference(input);
  assert.ok(result, `Expected a reference for: ${input}`);
  assert.equal(result.book, book, input);
  assert.equal(result.chapter, chapter, input);
  assert.equal(result.verseStart, verseStart, input);
  assert.equal(result.verseEnd, verseEnd, input);
}

const multiple = parseScriptureReferences('Read John chapter three verse sixteen and Romans eight fourteen to seventeen');
assert.equal(multiple.length, 2);
assert.equal(multiple[0].book, 'John');
assert.equal(multiple[1].book, 'Romans');

assert.deepEqual(parseRelativeVerseRange('from verse four to verse seven'), { verseStart: 4, verseEnd: 7 });
assert.equal(parseDirectScriptureReference('John chapter ninety-nine verse one'), null);
assert.equal(parseDirectScriptureReference('not a Bible reference'), null);

console.log(`voice-engine tests passed (${cases.length + 4} assertions)`);
