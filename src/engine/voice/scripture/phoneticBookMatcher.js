import { BIBLE_BOOKS, BOOK_ALIASES, resolveBibleBook } from './bibleBookDictionary.js';

const MANUAL_PHONETIC_VARIANTS = Object.freeze({
  Amos: ['a must', 'a moss', 'almost', 'amos'],
  Ezekiel: ['easy kill', 'easy keel', 'ez e keel', 'ezekiel'],
  Habakkuk: ['have a cook', 'habba cook', 'habakkuk'],
  Romans: ['roman', 'romans', 'roamans'],
  Hebrews: ['hebrew', 'hebrews', 'he bros'],
  Zephaniah: ['zeph and i ah', 'zephania'],
  Zechariah: ['zecharia', 'zech aria'],
  Thessalonians: ['thessalonians'],
});

function clean(value = '') {
  return String(value).toLowerCase().replace(/[.,;!?()[\]{}]/g, ' ').replace(/\s+/g, ' ').trim();
}

function tokens(value = '') {
  return clean(value).split(' ').filter(Boolean);
}

function levenshtein(left, right) {
  const a = String(left); const b = String(right);
  const row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    let previous = row[0]; row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const current = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = current;
    }
  }
  return row[b.length];
}

function jaroWinkler(left, right) {
  const a = clean(left); const b = clean(right);
  if (a === b) return 1;
  if (!a || !b) return 0;
  const distance = Math.max(Math.floor(Math.max(a.length, b.length) / 2) - 1, 0);
  const aMatches = new Array(a.length).fill(false); const bMatches = new Array(b.length).fill(false);
  let matches = 0;
  for (let i = 0; i < a.length; i += 1) {
    for (let j = Math.max(0, i - distance); j <= Math.min(i + distance + 1, b.length) - 1; j += 1) {
      if (bMatches[j] || a[i] !== b[j]) continue;
      aMatches[i] = true; bMatches[j] = true; matches += 1; break;
    }
  }
  if (!matches) return 0;
  const aSequence = a.split('').filter((_, index) => aMatches[index]);
  const bSequence = b.split('').filter((_, index) => bMatches[index]);
  let transpositions = 0;
  for (let i = 0; i < aSequence.length; i += 1) if (aSequence[i] !== bSequence[i]) transpositions += 1;
  const jaro = (matches / a.length + matches / b.length + (matches - transpositions / 2) / matches) / 3;
  const prefix = a.split('').findIndex((character, index) => character !== b[index]);
  const commonPrefix = Math.min(prefix < 0 ? Math.min(a.length, b.length) : prefix, 4);
  return jaro + commonPrefix * 0.1 * (1 - jaro);
}

function similarity(left, right) {
  const a = clean(left); const b = clean(right);
  if (a === b) return 1;
  const edit = 1 - levenshtein(a, b) / Math.max(a.length, b.length, 1);
  return Math.max(edit, jaroWinkler(a, b));
}

const aliasesByBook = Object.fromEntries(BIBLE_BOOKS.map((book) => [book, new Set([clean(book)])]));
for (const [alias, book] of Object.entries(BOOK_ALIASES)) aliasesByBook[book]?.add(clean(alias));
for (const [book, variants] of Object.entries(MANUAL_PHONETIC_VARIANTS)) for (const variant of variants) aliasesByBook[book]?.add(clean(variant));

/**
 * Explicit phonetic vocabulary for every canonical Bible book. The baseline
 * contains every canonical name and registered abbreviation; difficult spoken
 * variants are layered on top without changing ordinary language globally.
 */
export const BIBLICAL_PHONETIC_DICTIONARY = Object.freeze(Object.fromEntries(
  BIBLE_BOOKS.map((book) => [book, Object.freeze([...aliasesByBook[book]])]),
));

const ALL_VARIANTS = Object.entries(BIBLICAL_PHONETIC_DICTIONARY).flatMap(([book, variants]) => variants.map((variant) => ({ book, variant })));

function candidateForPhrase(phrase, corrections = []) {
  const value = clean(phrase);
  const custom = corrections.filter((item) => item?.enabled !== false && clean(item.phrase) === value);
  if (custom.length) return { book: custom[custom.length - 1].book, variant: value, score: 1, method: 'confirmed_correction', source: custom[custom.length - 1].scope || 'user' };
  const exact = ALL_VARIANTS.find((item) => item.variant === value);
  if (exact) return { ...exact, score: 1, method: resolveBibleBook(value) ? 'known_alias' : 'phonetic_dictionary' };
  const ranked = ALL_VARIANTS.map((item) => ({ ...item, score: similarity(value, item.variant) })).sort((a, b) => b.score - a.score);
  const best = ranked[0];
  return best && best.score >= 0.78 ? { ...best, method: 'phonetic_similarity' } : null;
}

export function rankBibleBookCandidates(input = '', { limit = 5, corrections = [] } = {}) {
  const value = clean(input); if (!value) return [];
  const custom = corrections.filter((item) => item?.enabled !== false).map((item) => ({ book: item.book, variant: clean(item.phrase), score: similarity(value, item.phrase), method: 'confirmed_correction', source: item.scope || 'user' }));
  const ranked = [...custom, ...ALL_VARIANTS.map((item) => ({ ...item, score: similarity(value, item.variant), method: 'phonetic_similarity' }))]
    .sort((a, b) => b.score - a.score);
  const distinct = new Map();
  for (const item of ranked) if (!distinct.has(item.book)) distinct.set(item.book, item);
  return [...distinct.values()].slice(0, limit);
}

function replaceSpan(text, phrase, replacement) {
  const index = text.toLowerCase().indexOf(phrase.toLowerCase());
  if (index < 0) return text;
  return `${text.slice(0, index)}${replacement}${text.slice(index + phrase.length)}`;
}

/**
 * Correct a possible book name only when the transcript has reference grammar.
 * This is the guard that keeps ordinary speech such as “I almost missed it”
 * from becoming Amos.
 */
export function correctBiblicalBookNames(input = '', { corrections = [] } = {}) {
  const text = clean(input);
  const cue = text.search(/\b(?:chapter|chap|verse|verses)\b|\d+\s*:/i);
  if (cue < 0) return { normalizedTranscript: text, correctionDetails: [], candidates: [] };
  const prefix = text.slice(0, cue).trim();
  if (!prefix) return { normalizedTranscript: text, correctionDetails: [], candidates: [] };

  const prefixTokens = tokens(prefix);
  // Preserve any registered book alias already present in the spoken prefix.
  // The prefix can also contain an introduction such as "please read", so
  // inspect token windows instead of requiring the entire prefix to match.
  for (let size = Math.min(4, prefixTokens.length); size >= 1; size -= 1) {
    for (let start = 0; start + size <= prefixTokens.length; start += 1) {
      if (resolveBibleBook(prefixTokens.slice(start, start + size).join(' '))) return { normalizedTranscript: text, correctionDetails: [], candidates: [] };
    }
  }
  const possible = [];
  for (let size = Math.min(4, prefixTokens.length); size >= 1; size -= 1) {
    for (let start = 0; start + size <= prefixTokens.length; start += 1) {
      // Never detach the book name from a preceding number. Otherwise the
      // fuzzy matcher can turn "2 Timothy" into "2 1 Timothy" because the
      // unnumbered suffix is equally close to both numbered books.
      if (start > 0 && /^(?:1|2|3|first|second|third)$/.test(prefixTokens[start - 1])) continue;
      const phrase = prefixTokens.slice(start, start + size).join(' ');
      const match = candidateForPhrase(phrase, corrections);
      if (!match) continue;
      const exactKnown = resolveBibleBook(phrase);
      if (exactKnown) continue;
      possible.push({ ...match, phrase, start });
    }
  }
  possible.sort((a, b) => b.score - a.score || b.phrase.length - a.phrase.length);
  const selected = possible[0];
  if (!selected || selected.score < 0.78) return { normalizedTranscript: text, correctionDetails: [], candidates: rankBibleBookCandidates(prefix, { corrections }) };
  const normalizedTranscript = replaceSpan(text, selected.phrase, selected.book.toLowerCase());
  const candidates = rankBibleBookCandidates(selected.phrase, { corrections }).filter((item) => item.score >= Math.max(0.68, selected.score - 0.15));
  return {
    normalizedTranscript,
    correctionDetails: [{ from: selected.phrase, to: selected.book, reason: 'context-gated biblical book phonetic correction', score: Number(selected.score.toFixed(3)), method: selected.method }],
    candidates,
  };
}

export { levenshtein, jaroWinkler, similarity };
