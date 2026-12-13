const DEFAULT_STORAGE_KEY = 'shema_voice_recognition_corrections_v1';

function readEntries(storageKey) {
  if (typeof localStorage === 'undefined') return [];
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) || '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function writeEntries(storageKey, entries) {
  if (typeof localStorage !== 'undefined') localStorage.setItem(storageKey, JSON.stringify(entries));
  return entries;
}

/**
 * Controlled, explicit correction memory. Only confirm() adds a correction;
 * recognition results never write to this store automatically.
 */
export function createRecognitionCorrectionStore({ scope = 'user', storageKey = DEFAULT_STORAGE_KEY, initial = [] } = {}) {
  let entries = [...readEntries(storageKey), ...initial].filter((item) => item?.phrase && item?.book);

  function list() { return entries.map((item) => ({ ...item })); }
  function save(next) { entries = next; writeEntries(storageKey, entries); return list(); }
  function confirm({ phrase, book, source = 'confirmed', notes = '' } = {}) {
    const normalizedPhrase = String(phrase || '').trim().toLowerCase();
    if (!normalizedPhrase || !book) throw new Error('A correction phrase and Bible book are required.');
    const existing = entries.find((item) => item.phrase === normalizedPhrase && item.scope === scope);
    const nextEntry = { id: existing?.id || `correction-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, phrase: normalizedPhrase, book, scope, source, notes, enabled: true, confirmedAt: new Date().toISOString() };
    return save(existing ? entries.map((item) => item.id === existing.id ? { ...item, ...nextEntry } : item) : [...entries, nextEntry]);
  }
  function setEnabled(id, enabled) { return save(entries.map((item) => item.id === id ? { ...item, enabled: Boolean(enabled) } : item)); }
  function remove(id) { return save(entries.filter((item) => item.id !== id)); }
  function reset() { return save([]); }

  return Object.freeze({ scope, list, confirm, setEnabled, remove, reset });
}

export { DEFAULT_STORAGE_KEY };
