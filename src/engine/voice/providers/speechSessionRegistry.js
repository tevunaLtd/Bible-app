let activeSession = null;
let sequence = 0;

export function createSpeechSessionId(scope = 'voice') { sequence += 1; return `${scope}-${Date.now()}-${sequence}`; }

export function claimSpeechSession(id, provider) {
  if (activeSession && activeSession.id !== id) {
    try { activeSession.provider?.stop?.(); } catch {}
    try { activeSession.provider?.dispose?.(); } catch {}
  }
  activeSession = { id, provider };
  return id;
}

export function isSpeechSessionCurrent(id) { return Boolean(activeSession?.id === id); }

export function releaseSpeechSession(id, provider) {
  if (activeSession?.id !== id || (provider && activeSession.provider !== provider)) return false;
  try { provider?.stop?.(); } catch {}
  try { provider?.dispose?.(); } catch {}
  activeSession = null;
  return true;
}

export function invalidateSpeechSessions() {
  if (activeSession) releaseSpeechSession(activeSession.id, activeSession.provider);
  activeSession = null;
}
