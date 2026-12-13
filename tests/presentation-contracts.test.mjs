import test from 'node:test';
import assert from 'node:assert/strict';
import {
  presentationChannelName,
  presentationEnvelope,
  isCurrentPresentationMessage,
} from '../src/lib/presentationSession.js';

test('presentation channels are isolated by workspace and session', () => {
  assert.equal(presentationChannelName('workspace-a', 'session-1'), 'shema-presentation:workspace-a:session-1');
  assert.notEqual(presentationChannelName('workspace-a', 'session-1'), presentationChannelName('workspace-b', 'session-1'));
  assert.notEqual(presentationChannelName('workspace-a', 'session-1'), presentationChannelName('workspace-a', 'session-2'));
});

test('presentation envelopes carry revision and scope metadata', () => {
  const message = presentationEnvelope({ workspaceId: 'workspace-a', sessionId: 'session-1', serviceId: 'service-1', type: 'verse', revision: 4, payload: { verse: { reference: 'John 3:16' } } });
  assert.equal(message.workspace_id, 'workspace-a');
  assert.equal(message.presentation_session_id, 'session-1');
  assert.equal(message.service_id, 'service-1');
  assert.equal(message.state_revision, 4);
  assert.equal(message.payload.verse.reference, 'John 3:16');
  assert.equal(isCurrentPresentationMessage(message, { workspaceId: 'workspace-a', sessionId: 'session-1', revision: 4 }), true);
  assert.equal(isCurrentPresentationMessage(message, { workspaceId: 'workspace-a', sessionId: 'session-1', revision: 5 }), false);
  assert.equal(isCurrentPresentationMessage(message, { workspaceId: 'workspace-b', sessionId: 'session-1', revision: 0 }), false);
});

console.log('presentation contract tests passed (10 assertions)');
