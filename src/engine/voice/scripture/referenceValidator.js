import { CHAPTER_COUNTS } from '../../../lib/constants.js';
import { getKjvChapterCount, getKjvVerseCount } from './verseCountMetadata.js';

function chapterCount(book, verseCounts) {
  if (verseCounts) return Object.keys(verseCounts).filter((key) => key.startsWith(`${book}.`)).length;
  return getKjvChapterCount(book) || CHAPTER_COUNTS[book] || null;
}
function verseCount(book, chapter, { translationId = 'KJV', verseCounts = null } = {}) {
  if (verseCounts) return verseCounts?.[`${book}.${chapter}`] ?? null;
  return String(translationId).toUpperCase() === 'KJV' ? getKjvVerseCount(book, chapter) : null;
}

export function validateReference(reference, { translationId = 'KJV', verseCounts = null } = {}) {
  const maxChapter = chapterCount(reference.book, verseCounts);
  if (!maxChapter || !Number.isInteger(reference.chapter) || reference.chapter < 1 || reference.chapter > maxChapter) return { valid: false, metadataAvailable: true, reason: 'invalid_chapter' };
  const start = reference.verseStart == null ? 1 : reference.verseStart;
  if (!Number.isInteger(start) || start < 1) return { valid: false, metadataAvailable: true, reason: 'invalid_verse_range' };
  const startMax = verseCount(reference.book, reference.chapter, { translationId, verseCounts });
  if (!Number.isInteger(startMax)) return { valid: false, metadataAvailable: false, reason: 'metadata_unavailable' };
  if (start > startMax) return { valid: false, metadataAvailable: true, reason: 'verse_out_of_bounds', maxVerse: startMax };

  if (reference.crossChapter) {
    const endChapter = reference.chapterEnd;
    if (!Number.isInteger(endChapter) || endChapter < reference.chapter || endChapter > maxChapter) return { valid: false, metadataAvailable: true, reason: 'invalid_end_chapter' };
    if (reference.verseEnd == null) return { valid: false, metadataAvailable: true, reason: 'invalid_verse_range' };
    const endMax = verseCount(reference.book, endChapter, { translationId, verseCounts });
    if (!Number.isInteger(endMax)) return { valid: false, metadataAvailable: false, reason: 'metadata_unavailable' };
    if (reference.verseEnd < 1 || reference.verseEnd > endMax) return { valid: false, metadataAvailable: true, reason: 'verse_out_of_bounds', maxVerse: endMax };
    if (endChapter === reference.chapter && reference.verseEnd < start) return { valid: false, metadataAvailable: true, reason: 'invalid_verse_range' };
    return { valid: true, metadataAvailable: true, reason: 'validated_book_chapter_verse', maxVerse: startMax, maxEndVerse: endMax };
  }

  const numbers = reference.nonContiguous ? (reference.verseNumbers || [start]) : [start, reference.verseEnd == null ? start : reference.verseEnd];
  if (numbers.some((value) => !Number.isInteger(value) || value < 1 || value > startMax)) return { valid: false, metadataAvailable: true, reason: 'verse_out_of_bounds', maxVerse: startMax };
  if (!reference.nonContiguous && reference.verseEnd != null && reference.verseEnd < start) return { valid: false, metadataAvailable: true, reason: 'invalid_verse_range' };
  return { valid: true, metadataAvailable: true, reason: 'validated_book_chapter_verse', maxVerse: startMax };
}
