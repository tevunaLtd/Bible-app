import assert from 'node:assert/strict';
import { BIBLE_BOOKS } from '../src/engine/voice/scripture/bibleBookDictionary.js';
import { KJV_VERSE_COUNTS, getKjvChapterCount, getKjvVerseCount } from '../src/engine/voice/scripture/verseCountMetadata.js';
import { parseDirectScriptureReference, parseScriptureReferences } from '../src/engine/voice/scripture/referenceParser.js';
import { validateReference } from '../src/engine/voice/scripture/referenceValidator.js';
import { createShemaVoiceEngine } from '../src/engine/voice/ShemaVoiceEngine.js';
import { parseVoiceCommand, resolveVoiceCommand } from '../src/engine/voice/commands/voiceCommandParser.js';

let assertions = 0;
const check = (condition, message) => { assert.ok(condition, message); assertions += 1; };

// Every KJV chapter is exercised at its first and last verse, plus one invalid boundary.
for (const book of BIBLE_BOOKS) {
  check(KJV_VERSE_COUNTS[book], `metadata missing for ${book}`);
  for (let chapter = 1; chapter <= getKjvChapterCount(book); chapter += 1) {
    const last = getKjvVerseCount(book, chapter);
    const first = parseDirectScriptureReference(`${book} ${chapter}:1`);
    const final = parseDirectScriptureReference(`${book} ${chapter}:${last}`);
    const invalid = parseDirectScriptureReference(`${book} ${chapter}:${last + 1}`);
    check(first?.valid === true, `${book} ${chapter}:1`);
    check(final?.valid === true, `${book} ${chapter}:${last}`);
    check(invalid === null, `${book} ${chapter}:${last + 1} must be rejected`);
  }
}

const selected = createShemaVoiceEngine();
const nonContiguous = selected.detect('John 3:16 and 18');
check(nonContiguous.canonicalReference === 'John 3:16,18', 'non-contiguous canonical reference');
check(nonContiguous.nonContiguous === true && nonContiguous.verseNumbers.join(',') === '16,18', 'non-contiguous verse list');
const crossChapter = selected.detect('John 3:16 to 4:2');
check(crossChapter.crossChapter === true && crossChapter.chapterEnd === 4 && crossChapter.verseEnd === 2, 'cross-chapter range');
check(selected.detect('Jude verse five').canonicalReference === 'Jude 1:5', 'single-chapter Jude grammar');
check(selected.detect('2 John verse 9').canonicalReference === '2 John 1:9', 'single-chapter numbered book grammar');
check(selected.detect('John chapter three verse').type === 'incomplete_reference', 'incomplete trailing verse grammar');
check(selected.detect('I saw John 3 days ago').type === 'no_match', 'ordinary sentence false positive prevention');
const phonetic = selected.detect('John Chapter TV, verse 16');
check(phonetic.requiresConfirmation === true && phonetic.automaticPresentationEligible === false, 'phonetic correction requires confirmation');
check(phonetic.rawTranscript.includes('TV') && phonetic.correctionDetails.length > 0, 'raw transcript and correction details preserved');
check(parseScriptureReferences('John 3:16 and Romans 8:14').length === 2, 'multiple references remain distinct');

const alternatives = selected.detectAlternatives([
  { transcript: 'John 3:16', confidence: 0.86 },
  { transcript: 'John 3:18', confidence: 0.84 },
]);
check(alternatives.requiresConfirmation === true, 'disagreeing alternatives require confirmation');
check(alternatives.automaticPresentationEligible === false, 'disagreeing alternatives cannot auto-present');

const confirmed = createShemaVoiceEngine();
check(confirmed.detect('Romans').type === 'incomplete_reference', 'multi-utterance book assembly starts pending context');
check(confirmed.detect('chapter eight').pending.chapter === 8, 'multi-utterance chapter assembly');
check(confirmed.detect('verse fourteen').canonicalReference === 'Romans 8:14', 'multi-utterance verse assembly');
const detected = confirmed.detect('John 3:16');
confirmed.confirm(detected.reference);
const next = confirmed.detect('next verse');
const resolved = confirmed.resolveCommand(next);
check(resolved.valid && resolved.reference.verseStart === 17, 'next verse resolves from confirmed context');
check(confirmed.context.get().lastConfirmed.canonicalReference === 'John 3:16', 'confirmed context persists separately');
confirmed.setEditorPreview(detected.reference);
check(confirmed.context.get().editorPreview.canonicalReference === 'John 3:16', 'editor preview context is separate');
const persistent = createShemaVoiceEngine({ context: { expiryMs: 1, now: (() => { let value = 0; return () => value; })() } });
persistent.detect('John 3:16');
check(persistent.context.get().lastDetected.canonicalReference === 'John 3:16', 'detected context is not automatically expired');
confirmed.resetContext();
check(confirmed.context.get().lastConfirmed === null, 'context reset clears confirmed reference');

const unsupported = parseVoiceCommand('switch to Unknown Translation', { availableTranslations: ['KJV', 'NIV'] });
check(unsupported.action === 'unsupportedTranslation' && unsupported.valid === false, 'unsupported translations are deterministic');
check(resolveVoiceCommand(unsupported, {}, { availableTranslations: ['KJV', 'NIV'] }).valid === false, 'unsupported translation cannot resolve');
check(validateReference({ book: 'John', chapter: 3, verseStart: 16, verseEnd: 16 }, { translationId: 'UNKNOWN' }).reason === 'metadata_unavailable', 'unknown translation metadata is explicit');

console.log(`SV-001B hardening tests passed (${assertions} assertions)`);
