import { BOOK_PATTERN, resolveBibleBook } from './bibleBookDictionary.js';
import { normalizeReferenceTranscript, getSpeechCorrectionDetails } from '../transcription/transcriptNormalizer.js';
import { validateReference } from './referenceValidator.js';
import { correctBiblicalBookNames } from './phoneticBookMatcher.js';

const BOOK_REGEX = new RegExp(`(?<![a-z])(${BOOK_PATTERN})(?![a-z])`, 'gi');
const SINGLE_CHAPTER_BOOKS = new Set(['Obadiah', 'Philemon', '2 John', '3 John', 'Jude']);
const LEADING_NUMBER = /^([0-9]+)(?![0-9])/;

function canonicalReference(reference) {
  if (reference.chapterOnly) return `${reference.book} ${reference.chapter}`;
  if (reference.crossChapter) return `${reference.book} ${reference.chapter}:${reference.verseStart}-${reference.chapterEnd}:${reference.verseEnd}`;
  if (reference.toEnd) return `${reference.book} ${reference.chapter}:${reference.verseStart}-end`;
  if (reference.nonContiguous) return `${reference.book} ${reference.chapter}:${reference.verseNumbers.join(',')}`;
  if (reference.verseEnd != null && reference.verseEnd !== reference.verseStart) return `${reference.book} ${reference.chapter}:${reference.verseStart}-${reference.verseEnd}`;
  return `${reference.book} ${reference.chapter}:${reference.verseStart}`;
}
function takeNumber(text) { const match = text.match(LEADING_NUMBER); return match ? { value: Number(match[1]), rest: text.slice(match[0].length) } : null; }
function stripWord(text, word) { const match = text.match(new RegExp(`^${word}\\b\\s*`, 'i')); return match ? text.slice(match[0].length) : null; }
function afterBookLooksLikeReference(rest) { return /^(?:chapter\b|verse\b|[0-9])/i.test(rest); }
function hasUnrelatedChapterTail(tail) { return /^(?:days?|weeks?|months?|years?|ago\b|is\b|was\b|were\b|has\b|had\b|children\b|people\b|items?\b)/i.test(tail.trim()); }

function parseBookSegment(book, rest, rawTranscript, normalizedTranscript, matchedText, matchIndex) {
  let text = rest.trim();
  if (!afterBookLooksLikeReference(text)) return { kind: 'none' };
  let chapter = null; let chapterExplicit = false; let verseOnly = false;
  const chapterText = stripWord(text, 'chapter');
  if (chapterText != null) { chapterExplicit = true; text = chapterText.trim(); }
  if (SINGLE_CHAPTER_BOOKS.has(book) && chapterText == null) {
    const verseText = stripWord(text, 'verse') ?? stripWord(text, 'verses');
    if (verseText != null) { verseOnly = true; chapter = 1; text = verseText.trim(); }
  }
  if (chapter == null && !verseOnly) {
    const first = takeNumber(text); if (!first) return { kind: chapterExplicit ? 'incomplete' : 'none' };
    chapter = first.value; text = first.rest.trim();
  }

  let verseStart = null; let verseEnd = null; let chapterEnd = null; let toEnd = false; let nonContiguous = false; let verseNumbers = null; let explicitVerse = false;
  if (!verseOnly && text.startsWith(':')) text = text.slice(1).trim();
  const fromRangeAtStart = text.match(/^from\s+verse\s+(\d+)\s+(?:to|through)\s+(?:verse\s+)?(\d+|the\s+end)/i);
  if (fromRangeAtStart) {
    explicitVerse = true; verseStart = Number(fromRangeAtStart[1]); toEnd = /the\s+end/i.test(fromRangeAtStart[2]); verseEnd = toEnd ? null : Number(fromRangeAtStart[2]); text = text.slice(fromRangeAtStart[0].length).trim();
  } else {
    const verseWord = stripWord(text, 'verse') ?? stripWord(text, 'verses');
    if (verseWord != null) { explicitVerse = true; text = verseWord.trim(); }
    else if (/^and\s+verse\b/i.test(text)) { explicitVerse = true; text = text.replace(/^and\s+verse\b\s*/i, ''); }
    else if (!verseOnly && !chapterExplicit) {
      const compactVerse = takeNumber(text); if (compactVerse) { explicitVerse = true; verseStart = compactVerse.value; text = compactVerse.rest.trim(); }
    }
    if (verseOnly) explicitVerse = true;
    if (explicitVerse && verseStart == null) { const firstVerse = takeNumber(text); if (!firstVerse) return { kind: 'incomplete', book, chapter, matchedText, rawTranscript, normalizedTranscript }; verseStart = firstVerse.value; text = firstVerse.rest.trim(); }
  }
  if (verseStart == null) {
    if (hasUnrelatedChapterTail(text)) return { kind: 'none' };
    return { kind: 'reference', reference: { book, chapter, verseStart: 1, verseEnd: null, chapterOnly: true, matchedText, rawTranscript, normalizedTranscript, matchIndex }, tail: text };
  }
  if (verseEnd == null && !toEnd) verseEnd = verseStart;

  const cross = text.match(/^(?:to|through)\s+(?:(?:chapter\s+)?([0-9]+)\s*:\s*(?:verse\s+)?([0-9]+)|chapter\s+([0-9]+)\s+verse\s+([0-9]+))/i);
  if (cross) { chapterEnd = Number(cross[1] || cross[3]); verseEnd = Number(cross[2] || cross[4]); text = text.slice(cross[0].length).trim(); }
  else {
    const range = text.match(/^(?:-|to|through)\s*(?:verses?\s*)?(\d+|the\s+end|end)/i);
    if (range) { toEnd = /the\s+end|^end$/i.test(range[1]); verseEnd = toEnd ? null : Number(range[1]); text = text.slice(range[0].length).trim(); }
    else {
      const nonContiguousMatch = text.match(/^and\s+(?:verse\s+)?(\d+)/i);
      if (nonContiguousMatch) { nonContiguous = true; verseNumbers = [verseStart, Number(nonContiguousMatch[1])]; verseEnd = Number(nonContiguousMatch[1]); text = text.slice(nonContiguousMatch[0].length).trim(); }
    }
  }
  const trailingFrom = text.match(/^from\s+verse\s+(\d+)\s+(?:to|through)\s+(?:verse\s+)?(\d+|the\s+end)/i);
  if (trailingFrom) { verseStart = Number(trailingFrom[1]); toEnd = /the\s+end/i.test(trailingFrom[2]); verseEnd = toEnd ? null : Number(trailingFrom[2]); text = text.slice(trailingFrom[0].length).trim(); }
  const toTheEnd = text.match(/^to\s+the\s+end\b/i);
  if (toTheEnd) { toEnd = true; verseEnd = null; text = text.slice(toTheEnd[0].length).trim(); }
  return { kind: 'reference', reference: { book, chapter, chapterEnd, verseStart, verseEnd, chapterOnly: false, toEnd, crossChapter: Boolean(chapterEnd), nonContiguous, verseNumbers, matchedText, rawTranscript, normalizedTranscript, matchIndex }, tail: text };
}

function decorate(reference, correctionDetails, validationOptions = {}, bookCandidates = []) {
  const validation = validateReference(reference, validationOptions); if (!validation.valid) return null;
  const corrected = correctionDetails.length > 0;
  const correctionScores = correctionDetails.map((item) => Number(item.score)).filter(Number.isFinite);
  const correctionConfidence = correctionScores.length ? correctionScores.reduce((sum, score) => sum + score, 0) / correctionScores.length : 0.78;
  const confidence = corrected ? Math.max(0.68, Math.min(0.89, correctionConfidence)) : 1;
  return { ...reference, canonicalReference: canonicalReference(reference), detectionMethod: corrected ? 'phonetic_correction' : 'explicit_reference', confidence, confidenceReason: corrected ? 'validated reference after a context-gated speech correction' : 'validated explicit book/chapter/verse grammar', requiresConfirmation: corrected, valid: true, metadataAvailable: validation.metadataAvailable, warnings: corrected ? ['Speech transcript contained a context-sensitive correction; confirm before presentation.'] : [], correctionDetails, bookCandidates, candidates: [] };
}

export function parseScriptureCandidates(input = '', validationOptions = {}) {
  const rawTranscript = String(input); const initialTranscript = normalizeReferenceTranscript(rawTranscript); if (!initialTranscript) return [];
  const bookCorrection = correctBiblicalBookNames(initialTranscript, { corrections: validationOptions.corrections || [] });
  const normalizedTranscript = bookCorrection.normalizedTranscript; const corrections = [...getSpeechCorrectionDetails(rawTranscript), ...bookCorrection.correctionDetails]; const candidates = [];
  const matches = [...normalizedTranscript.matchAll(BOOK_REGEX)];
  for (let index = 0; index < matches.length; index += 1) {
    const match = matches[index]; const book = resolveBibleBook(match[1].replace(/\s+/g, ' ').trim()); if (!book) continue;
    const start = match.index + match[0].length; const nextStart = matches[index + 1]?.index ?? normalizedTranscript.length; const segment = normalizedTranscript.slice(start, nextStart);
    const parsed = parseBookSegment(book, segment, rawTranscript, normalizedTranscript, match[0], match.index);
    if (parsed.kind === 'reference') { const reference = decorate(parsed.reference, corrections, validationOptions, bookCorrection.candidates); if (reference) candidates.push({ kind: 'reference', reference }); }
    else if (parsed.kind === 'incomplete') candidates.push({ kind: 'incomplete', ...parsed, rawTranscript, normalizedTranscript, correctionDetails: corrections });
  }
  return candidates;
}

export function parseScriptureReferences(input = '', validationOptions = {}) { const references = []; for (const candidate of parseScriptureCandidates(input, validationOptions)) { const ref = candidate.reference; if (ref && !references.some((item) => item.canonicalReference === ref.canonicalReference)) references.push(ref); } return references; }
export function parseDirectScriptureReference(input = '', validationOptions = {}) { return parseScriptureReferences(input, validationOptions)[0] || null; }
export function parseRelativeVerseRange(input = '') { const text = normalizeReferenceTranscript(input); const match = text.match(/\b(?:from\s+)?verse\s+(\d+)(?:\s*(?:to|through|and|-)\s*)?(?:verse\s*)?(\d+)\b/i); return match ? { verseStart: Number(match[1]), verseEnd: Number(match[2]) } : null; }
export function formatDetectedReference(reference) { return canonicalReference(reference); }
