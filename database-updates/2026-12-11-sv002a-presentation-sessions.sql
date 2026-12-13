-- SV-002A: make presentation sessions the canonical workspace-aware store.
-- Back up voice_presentation_sessions before running this migration in production.
-- This migration is additive/non-destructive; existing service sessions keep their IDs.

ALTER TABLE voice_presentation_sessions
  MODIFY service_id CHAR(36) NULL,
  ADD COLUMN workspace_type VARCHAR(32) NULL AFTER service_id,
  ADD COLUMN workspace_id VARCHAR(160) NULL AFTER workspace_type,
  ADD COLUMN session_key VARCHAR(160) NULL AFTER workspace_id,
  ADD COLUMN presentation_mode VARCHAR(32) NOT NULL DEFAULT 'ad_hoc' AFTER status,
  ADD COLUMN output_status VARCHAR(32) NOT NULL DEFAULT 'standby' AFTER presentation_mode,
  ADD COLUMN state_json JSON NULL AFTER live_item_id,
  ADD COLUMN state_revision BIGINT UNSIGNED NOT NULL DEFAULT 0 AFTER state_json,
  ADD COLUMN projection_token_hash CHAR(64) NULL AFTER state_revision;

UPDATE voice_presentation_sessions
SET session_key = CONCAT('service:', service_id),
    presentation_mode = 'scheduled',
    output_status = CASE WHEN status = 'live' THEN 'live' ELSE 'standby' END
WHERE session_key IS NULL;

ALTER TABLE voice_presentation_sessions
  MODIFY session_key VARCHAR(160) NOT NULL,
  ADD UNIQUE KEY uq_voice_presentation_session_key (session_key),
  ADD INDEX idx_voice_presentation_workspace (workspace_type, workspace_id, status, updated_at);

-- Existing church-owned sessions remain service-linked and are not deleted.
-- Future API-created sessions populate workspace_type/workspace_id and may omit service_id.
