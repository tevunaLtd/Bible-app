import { normaliseSpokenNumbers, getSpeechCorrectionDetails } from './spokenNumberParser.js';

export function normalizeTranscript(input = '') { return String(input).replace(/\s+/g, ' ').trim(); }
export function normalizeReferenceTranscript(input = '') {
  const text = normalizeTranscript(input)
    .replace(/\b(?:the\s+)?book\s+of\s+/gi, '')
    .replace(/\b(?:open|turn)\s+(?:your\s+)?bibles?\s+to\s+/gi, '')
    .replace(/\b(?:let\s+us|let's)\s+open\s+(?:our\s+)?bibles?\s+to\s+/gi, '')
    .replace(/[.,;!?()[\]{}]/g, ' ');
  return normaliseSpokenNumbers(text).replace(/\s+/g, ' ').trim();
}
export function hasKnownSpeechCorrection(input = '') { return getSpeechCorrectionDetails(input).length > 0; }
export { getSpeechCorrectionDetails };
