const DEFAULT_EXPIRY_MS = 2 * 60 * 1000;
const emptyState = () => ({ current: null, pending: null, lastDetected: null, lastConfirmed: null, editorPreview: null, lastPresented: null, recent: [], translation: null });

export function createScriptureContextManager({ expiryMs = DEFAULT_EXPIRY_MS, now = () => Date.now() } = {}) {
  let state = emptyState();
  const fresh = (value) => value && now() - value.timestamp <= expiryMs;
  const snapshot = () => {
    // Confirmed, editor-preview, presented, and current context are deliberate
    // workspace state. Only an unfinished recognition assembly expires.
    const next = { ...state, pending: fresh(state.pending) ? state.pending : null };
    if (!next.pending) state.pending = null;
    return { ...next, recent: state.recent.filter(fresh) };
  };
  const timestamp = (value) => ({ ...value, timestamp: now() });
  return {
    get: snapshot,
    reset: () => { state = emptyState(); },
    setTranslation: (translation) => { state.translation = translation; },
    detect: (reference) => { const value = timestamp(reference); state.lastDetected = value; state.pending = value; state.current = state.lastConfirmed || value; state.recent = [...state.recent, value].slice(-20); return value; },
    setPending: (partial) => { state.pending = timestamp(partial); return state.pending; },
    clearPending: () => { state.pending = null; },
    confirm: (reference = state.pending || state.lastDetected) => { if (!reference) return null; const value = timestamp(reference); state.lastConfirmed = value; state.pending = null; state.current = value; return value; },
    setEditorPreview: (reference) => { if (!reference) return null; const value = timestamp(reference); state.editorPreview = value; return value; },
    present: (reference = state.lastConfirmed || state.editorPreview) => { if (!reference) return null; const value = timestamp(reference); state.lastPresented = value; state.current = state.lastConfirmed || value; return value; },
  };
}
