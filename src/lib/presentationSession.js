// Shared presentation contract used by Dashboard, Operator and Projection.
// The channel is scoped to the active workspace and presentation session;
// legacy bible-live messages are intentionally not used by SV-002A surfaces.

export function presentationWorkspaceId(activeWorkspace, fallback = 'local') {
  return activeWorkspace?.id || activeWorkspace?.personal_workspace_id || activeWorkspace?.organisation_id || activeWorkspace?.church_id || fallback;
}

export function presentationChannelName(workspaceId, sessionId = 'ad-hoc') {
  return `shema-presentation:${String(workspaceId || 'local')}:${String(sessionId || 'ad-hoc')}`;
}

export function createPresentationChannel(workspaceId, sessionId = 'ad-hoc') {
  if (typeof window === 'undefined' || !('BroadcastChannel' in window)) return null;
  return new BroadcastChannel(presentationChannelName(workspaceId, sessionId));
}

export function presentationEnvelope({ workspaceId, sessionId, type, revision = 0, serviceId = null, payload = {} }) {
  return {
    workspace_id: workspaceId || 'local',
    presentation_session_id: sessionId || 'ad-hoc',
    service_id: serviceId || null,
    type,
    state_revision: Number(revision || 0),
    sent_at: Date.now(),
    payload,
  };
}

export function isCurrentPresentationMessage(message, { workspaceId, sessionId, revision = 0 } = {}) {
  if (!message || message.workspace_id !== (workspaceId || 'local')) return false;
  if (message.presentation_session_id !== (sessionId || 'ad-hoc')) return false;
  return Number(message.state_revision || 0) >= Number(revision || 0);
}
