-- Community family management enhancement.
-- Safe incremental migration: preserves existing family and membership records.

ALTER TABLE member_families
  ADD COLUMN IF NOT EXISTS reference_code VARCHAR(64) NULL AFTER branch_id,
  ADD COLUMN IF NOT EXISTS primary_contact_member_id CHAR(36) NULL AFTER name,
  ADD COLUMN IF NOT EXISTS contact_phone VARCHAR(64) NULL AFTER primary_contact_member_id,
  ADD COLUMN IF NOT EXISTS contact_email VARCHAR(255) NULL AFTER contact_phone,
  ADD COLUMN IF NOT EXISTS country VARCHAR(128) NULL AFTER contact_email,
  ADD COLUMN IF NOT EXISTS region VARCHAR(128) NULL AFTER country,
  ADD COLUMN IF NOT EXISTS city VARCHAR(128) NULL AFTER region,
  ADD COLUMN IF NOT EXISTS declared_adults INT NULL AFTER address,
  ADD COLUMN IF NOT EXISTS declared_children INT NULL AFTER declared_adults,
  ADD COLUMN IF NOT EXISTS declared_dependants INT NULL AFTER declared_children,
  ADD COLUMN IF NOT EXISTS status VARCHAR(32) NOT NULL DEFAULT 'active' AFTER declared_dependants,
  ADD COLUMN IF NOT EXISTS archived_at DATETIME NULL AFTER status;

ALTER TABLE member_families
  ADD INDEX IF NOT EXISTS idx_family_status (status),
  ADD INDEX IF NOT EXISTS idx_family_reference (reference_code),
  ADD INDEX IF NOT EXISTS idx_family_primary_contact (primary_contact_member_id);

INSERT INTO schema_migrations (version, description)
VALUES ('2026-12-06-community-family-management', 'Add organisation community family registration fields and indexes')
ON DUPLICATE KEY UPDATE description = VALUES(description);
