import { parseScriptureCandidates, parseScriptureReferences, parseDirectScriptureReference, parseRelativeVerseRange, formatDetectedReference } from './scripture/referenceParser.js';
import { parseVoiceCommand, resolveVoiceCommand } from './commands/voiceCommandParser.js';
import { createScriptureContextManager } from './scripture/contextManager.js';
import { normalizeReferenceTranscript } from './transcription/transcriptNormalizer.js';
import { getSpeechCorrectionDetails } from './transcription/transcriptNormalizer.js';
import { resolveBibleBook } from './scripture/bibleBookDictionary.js';
import { correctBiblicalBookNames } from './scripture/phoneticBookMatcher.js';
import { createRecognitionCorrectionStore } from './scripture/recognitionCorrectionStore.js';

function scriptureType(reference) { return reference.crossChapter || (reference.verseEnd != null && reference.verseEnd !== reference.verseStart) || reference.nonContiguous ? 'scripture_range' : reference.chapterOnly ? 'chapter_reference' : 'scripture_reference'; }
function confidencePolicy({ valid, confidence, requiresConfirmation, metadataAvailable = true, speechConfidence = 1 }) {
  const interpretationConfidence = Math.max(0, Math.min(1, Number(confidence ?? 0)));
  const automaticPresentationEligible = Boolean(valid && metadataAvailable && !requiresConfirmation && speechConfidence >= 0.72 && interpretationConfidence >= 0.9);
  const confidenceClass = interpretationConfidence >= 0.9 && speechConfidence >= 0.72 ? 'high' : interpretationConfidence >= 0.65 ? 'medium' : 'low';
  return { speechConfidence, interpretationConfidence, confidenceClass, requiresConfirmation: Boolean(requiresConfirmation || !automaticPresentationEligible && valid), automaticPresentationEligible };
}

export function createShemaVoiceEngine(options = {}) {
  const context = createScriptureContextManager(options.context);
  const availableTranslations = options.availableTranslations || [];
  const correctionStore = options.correctionStore || createRecognitionCorrectionStore({ scope: options.correctionScope || 'user', storageKey: options.correctionStorageKey });
  let translationId = options.translationId || 'KJV';
  const validationOptions = () => ({ translationId, verseCounts: options.verseCounts || null, corrections: correctionStore.list() });
  const detect = (input, { speechConfidence = 1, updateContext = true } = {}) => {
    const rawTranscript = String(input || '');
    const normalized = normalizeReferenceTranscript(rawTranscript);
    const diagnosticCorrection = correctBiblicalBookNames(normalized, { corrections: correctionStore.list() });
    const baseDiagnostics = { rawTranscript, normalizedTranscript: normalized, candidateBooks: diagnosticCorrection.candidates, correctionDetails: [...getSpeechCorrectionDetails(rawTranscript), ...diagnosticCorrection.correctionDetails] };
    const pending = context.get().pending;
    const bareBook = resolveBibleBook(normalized);
    if (bareBook) {
      if (updateContext) context.setPending({ book: bareBook, assembly: 'book' });
      return { type: 'incomplete_reference', rawTranscript, valid: false, confidence: 0, requiresConfirmation: false, automaticPresentationEligible: false, candidates: [], pending: { book: bareBook }, warnings: ['Book received. Say the chapter and verse to complete the reference.'] };
    }
    let candidates = parseScriptureCandidates(rawTranscript, validationOptions());
    if (!candidates.length && pending?.book && /^(?:chapter|verse)\b/i.test(normalized)) {
      const assembledInput = `${pending.book}${pending.chapter ? ` ${pending.chapter}` : ''} ${rawTranscript}`;
      candidates = parseScriptureCandidates(assembledInput, validationOptions());
      const partial = candidates.find((candidate) => candidate.reference)?.reference;
      if (partial?.chapterOnly && !pending.chapter && /^chapter\b/i.test(normalized)) {
        if (updateContext) context.setPending({ book: pending.book, chapter: partial.chapter, assembly: 'book_chapter' });
        return { type: 'incomplete_reference', rawTranscript, valid: false, confidence: 0, requiresConfirmation: false, automaticPresentationEligible: false, candidates: [], pending: { book: pending.book, chapter: partial.chapter }, warnings: ['Chapter received. Say the verse to complete the reference.'] };
      }
    }
    const referenceCandidate = candidates.find((candidate) => candidate.reference);
    if (referenceCandidate?.reference) {
      const reference = referenceCandidate.reference; if (updateContext) context.detect(reference);
      const policy = confidencePolicy({ valid: reference.valid, confidence: reference.confidence, requiresConfirmation: reference.requiresConfirmation, metadataAvailable: reference.metadataAvailable, speechConfidence });
      return { type: scriptureType(reference), ...reference, reference, canonicalReference: formatDetectedReference(reference), rawTranscript, valid: true, confidence: reference.confidence, candidates: candidates.filter((candidate) => candidate.reference && candidate.reference !== reference).map((candidate) => candidate.reference), warnings: reference.warnings || [], diagnostics: { ...baseDiagnostics, normalizedTranscript: reference.normalizedTranscript, candidateBooks: reference.bookCandidates || baseDiagnostics.candidateBooks, validation: 'valid' }, ...policy };
    }
    const incomplete = candidates.find((candidate) => candidate.kind === 'incomplete');
    if (incomplete) return { type: 'incomplete_reference', rawTranscript, valid: false, confidence: 0, candidates: [], requiresConfirmation: false, automaticPresentationEligible: false, warnings: ['The scripture reference is incomplete. Please include the chapter or verse number.'] };
    const command = parseVoiceCommand(rawTranscript, { availableTranslations });
    if (command) {
      const resolved = resolveVoiceCommand(command, context.get(), { availableTranslations, ...validationOptions() });
      return { ...command, ...resolved, type: command.type === 'translation' ? 'translation_command' : 'navigation_command', rawTranscript, confidence: resolved.valid ? 1 : 0, interpretationConfidence: resolved.valid ? 1 : 0, speechConfidence, requiresConfirmation: false, automaticPresentationEligible: false, candidates: [] };
    }
    const relative = parseRelativeVerseRange(rawTranscript);
    if (relative) return { type: 'incomplete_reference', ...relative, rawTranscript, valid: false, confidence: 0, candidates: [], requiresConfirmation: false, automaticPresentationEligible: false, warnings: ['A current scripture context is required.'] };
    if (/^(?:chapter|verse)\b/i.test(normalized)) return { type: 'incomplete_reference', rawTranscript, valid: false, confidence: 0, interpretationConfidence: 0, speechConfidence, requiresConfirmation: false, automaticPresentationEligible: false, candidates: [], warnings: ['A book context is required before the chapter or verse can be completed.'] };
    return { type: 'no_match', rawTranscript, valid: false, confidence: 0, interpretationConfidence: 0, confidenceClass: 'low', speechConfidence, requiresConfirmation: false, automaticPresentationEligible: false, candidates: [], diagnostics: { ...baseDiagnostics, validation: 'no_match', reason: 'No valid biblical reference grammar was found.' } };
  };
  const engine = {
    context,
    parse(input) { const references = parseScriptureReferences(input, validationOptions()); if (references[0]) context.detect(references[0]); return references; },
    detect,
    detectAlternatives(alternatives = [], { updateContext = true } = {}) {
      const list = alternatives.map((alternative) => typeof alternative === 'string' ? { transcript: alternative, confidence: 0 } : alternative).filter((item) => item?.transcript);
      const results = list.map((item) => detect(item.transcript, { speechConfidence: Number(item.confidence || 0), updateContext: false }));
      const distinct = new Map(); for (const result of results) { const key = result.canonicalReference || `${result.type}:${result.action || result.rawTranscript}`; if (!distinct.has(key) || (result.interpretationConfidence || 0) > (distinct.get(key).interpretationConfidence || 0)) distinct.set(key, result); }
      const ranked = [...distinct.values()].sort((a, b) => Number(b.automaticPresentationEligible) - Number(a.automaticPresentationEligible) || (b.interpretationConfidence || 0) - (a.interpretationConfidence || 0));
      const selected = ranked[0] || detect('', { updateContext: false }); const conflictingReferences = ranked.filter((result) => result.canonicalReference && result.canonicalReference !== selected.canonicalReference);
      const requiresConfirmation = Boolean(selected.requiresConfirmation || conflictingReferences.length > 0 || (ranked.length > 1 && selected.canonicalReference));
      if (updateContext && selected.reference) context.detect(selected.reference);
      return { ...selected, selected, alternatives: ranked, candidates: ranked.slice(1), requiresConfirmation, automaticPresentationEligible: Boolean(selected.automaticPresentationEligible && !requiresConfirmation), warnings: requiresConfirmation ? [...(selected.warnings || []), 'Recognition alternatives disagree; confirm the selected reference before presenting.'] : (selected.warnings || []) };
    },
    resolveCommand(command, optionsForCommand = {}) { return resolveVoiceCommand(command, context.get(), { availableTranslations, ...validationOptions(), ...optionsForCommand }); },
    parseDirect: (input) => parseDirectScriptureReference(input, validationOptions()),
    parseCommand: (input) => parseVoiceCommand(input, { availableTranslations }),
    corrections: correctionStore,
    confirmCorrection: (correction) => correctionStore.confirm(correction),
    setCorrectionEnabled: (id, enabled) => correctionStore.setEnabled(id, enabled),
    removeCorrection: (id) => correctionStore.remove(id),
    resetCorrections: () => correctionStore.reset(),
    confirm: (reference) => context.confirm(reference),
    present: (reference) => context.present(reference),
    setEditorPreview: (reference) => context.setEditorPreview(reference),
    setTranslation: (nextTranslation) => { translationId = typeof nextTranslation === 'string' ? nextTranslation : nextTranslation?.id || 'KJV'; context.setTranslation(translationId); return translationId; },
    resetContext: () => context.reset(),
  };
  return engine;
}
