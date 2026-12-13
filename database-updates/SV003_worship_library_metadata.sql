-- SV-003 Worship Library metadata and rights fields.
-- Non-destructive: run once in phpMyAdmin against the active Shema database.
-- Existing song records are preserved.

SET @schema_name = DATABASE();

SET @sql = IF(
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = @schema_name AND table_name = 'voice_songs' AND column_name = 'first_line'),
  'SELECT 1',
  'ALTER TABLE voice_songs ADD COLUMN first_line VARCHAR(512) NULL AFTER alternative_title'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = @schema_name AND table_name = 'voice_songs' AND column_name = 'tune_name'),
  'SELECT 1',
  'ALTER TABLE voice_songs ADD COLUMN tune_name VARCHAR(255) NULL AFTER artist'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = @schema_name AND table_name = 'voice_songs' AND column_name = 'copyright_owner'),
  'SELECT 1',
  'ALTER TABLE voice_songs ADD COLUMN copyright_owner VARCHAR(255) NULL AFTER copyright_info'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = @schema_name AND table_name = 'voice_songs' AND column_name = 'copyright_notice'),
  'SELECT 1',
  'ALTER TABLE voice_songs ADD COLUMN copyright_notice VARCHAR(512) NULL AFTER copyright_owner'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = @schema_name AND table_name = 'voice_songs' AND column_name = 'ccli_song_number'),
  'SELECT 1',
  'ALTER TABLE voice_songs ADD COLUMN ccli_song_number VARCHAR(64) NULL AFTER licence_info'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = @schema_name AND table_name = 'voice_songs' AND column_name = 'rights_status'),
  'SELECT 1',
  'ALTER TABLE voice_songs ADD COLUMN rights_status VARCHAR(32) NOT NULL DEFAULT ''unknown'' AFTER ccli_song_number'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

UPDATE voice_songs SET rights_status = 'unknown' WHERE rights_status IS NULL OR rights_status = '';

INSERT IGNORE INTO schema_migrations (version, description)
VALUES ('2026-12-11-sv003-worship-library-metadata', 'SV-003 worship library metadata, rights and hymn arrangement fields');
