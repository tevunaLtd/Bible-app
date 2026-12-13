-- SV-002B: service metadata and template source references.
-- Back up the database first. This migration is additive and non-destructive.

ALTER TABLE voice_services ADD COLUMN description TEXT NULL AFTER service_type;
ALTER TABLE voice_service_template_items ADD COLUMN source_id CHAR(36) NULL AFTER title;

