-- SV-004: presentation sessions use namespaced workspace keys.
-- Apply this incremental migration to installations that already created the
-- SV-002A table. It is non-destructive and preserves existing sessions.

ALTER TABLE voice_presentation_sessions
  MODIFY workspace_id VARCHAR(160) NULL;
