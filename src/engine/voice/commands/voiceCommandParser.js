import { normalizeReferenceTranscript } from '../transcription/transcriptNormalizer.js';
import { validateReference } from '../scripture/referenceValidator.js';

export function parseVoiceCommand(input = '', { availableTranslations = [] } = {}) {
  const text = normalizeReferenceTranscript(input).toLowerCase();
  const count = text.match(/\b(?:next|following)\s+([0-9]+)\s+verses?\b/);
  if (count) return { type: 'navigation', action: 'nextVerses', count: Number(count[1]) };
  if (/\b(?:next|following)\s+verse\b/.test(text)) return { type: 'navigation', action: 'nextVerse' };
  if (/\b(?:previous|last|back to the previous)\s+verse\b/.test(text)) return { type: 'navigation', action: 'previousVerse' };
  if (/\bnext\s+chapter\b/.test(text)) return { type: 'navigation', action: 'nextChapter' };
  if (/\b(?:previous|prior)\s+chapter\b/.test(text)) return { type: 'navigation', action: 'previousChapter' };
  const fromVerse = text.match(/\b(?:read|go|continue)\s+(?:from\s+)?verse\s+([0-9]+)\b/); if (fromVerse) return { type: 'navigation', action: 'readFromVerse', verseStart: Number(fromVerse[1]) };
  const toVerse = text.match(/\b(?:continue|go|read)\s+to\s+verse\s+([0-9]+)\b/); if (toVerse) return { type: 'navigation', action: 'readToVerse', verseEnd: Number(toVerse[1]) };
  if (/\bread\s+(?:the\s+)?(?:whole|entire)\s+chapter\b/.test(text)) return { type: 'navigation', action: 'wholeChapter' };
  if (/\bread\s+to\s+the\s+end\s+of\s+the\s+chapter\b/.test(text)) return { type: 'navigation', action: 'toEndOfChapter' };
  if (/\bgo\s+back\s+to\s+the\s+previous\s+scripture\b/.test(text)) return { type: 'navigation', action: 'previousScripture' };
  const translation = text.match(/\bswitch\s+to\s+(.+?)(?:\s+translation)?$/);
  if (translation) {
    const name = translation[1].trim();
    if (availableTranslations.length && !availableTranslations.some((item) => String(item).toLowerCase() === name)) return { type: 'translation', action: 'unsupportedTranslation', name, valid: false, reason: 'translation_unavailable' };
    return { type: 'translation', name };
  }
  return null;
}

export function resolveVoiceCommand(command, context, { availableTranslations = [], translationId = 'KJV', verseCounts = null } = {}) {
  if (!command) return { valid: false, reason: 'no_command' };
  if (command.type === 'translation') {
    if (command.action === 'unsupportedTranslation') return { ...command, valid: false };
    const allowed = !availableTranslations.length || availableTranslations.some((item) => String(item).toLowerCase() === command.name.toLowerCase());
    return { ...command, valid: allowed, reason: allowed ? 'translation_available' : 'translation_unavailable' };
  }
  const current = context?.lastConfirmed || context?.current || context?.lastDetected || context;
  if (!current?.book || !Number.isInteger(current.chapter)) return { ...command, valid: false, reason: 'context_required' };
  const baseVerse = current.verseEnd || current.verseStart || 1;
  let reference = { book: current.book, chapter: current.chapter, verseStart: baseVerse, verseEnd: baseVerse, chapterOnly: false };
  if (command.action === 'nextVerse') reference = { ...reference, verseStart: baseVerse + 1, verseEnd: baseVerse + 1 };
  if (command.action === 'previousVerse') reference = { ...reference, verseStart: baseVerse - 1, verseEnd: baseVerse - 1 };
  if (command.action === 'nextVerses') reference = { ...reference, verseStart: baseVerse + 1, verseEnd: baseVerse + command.count };
  if (command.action === 'readFromVerse') reference = { ...reference, verseStart: command.verseStart, verseEnd: command.verseStart };
  if (command.action === 'readToVerse') reference = { ...reference, verseStart: current.verseStart || 1, verseEnd: command.verseEnd };
  if (command.action === 'wholeChapter') reference = { ...reference, verseStart: 1, verseEnd: null, toEnd: true };
  if (command.action === 'toEndOfChapter') reference = { ...reference, toEnd: true, verseEnd: null };
  if (command.action === 'nextChapter') reference = { book: current.book, chapter: current.chapter + 1, verseStart: 1, verseEnd: 1, chapterOnly: false };
  if (command.action === 'previousChapter') reference = { book: current.book, chapter: current.chapter - 1, verseStart: 1, verseEnd: 1, chapterOnly: false };
  if (command.action === 'previousScripture') return { ...command, reference: context?.recent?.slice(-2, -1)[0] || null, valid: Boolean(context?.recent?.slice(-2, -1)[0]), reason: 'previous_context' };
  const validation = validateReference(reference, { translationId, verseCounts });
  return { ...command, reference, valid: validation.valid, metadataAvailable: validation.metadataAvailable, reason: validation.reason, warnings: validation.valid ? [] : ['The navigation command reached a scripture boundary or has no valid context.'] };
}
