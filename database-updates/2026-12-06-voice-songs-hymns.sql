-- Shema Voice Songs & Hymns library
-- Apply once in phpMyAdmin for an existing installation. This update does not
-- drop, truncate, or replace any production records.

CREATE TABLE IF NOT EXISTS voice_songs (
  id CHAR(36) PRIMARY KEY,
  personal_workspace_id CHAR(36) NULL,
  church_id CHAR(36) NULL,
  created_by CHAR(36) NULL,
  is_global TINYINT(1) NOT NULL DEFAULT 0,
  title VARCHAR(255) NOT NULL,
  alternative_title VARCHAR(255) NULL,
  artist VARCHAR(255) NULL,
  hymn_number VARCHAR(64) NULL,
  song_type VARCHAR(64) NOT NULL DEFAULT 'song',
  language_code VARCHAR(16) NOT NULL DEFAULT 'en',
  musical_key VARCHAR(16) NULL,
  bpm DECIMAL(6,2) NULL,
  tags_json JSON NULL,
  copyright_info VARCHAR(512) NULL,
  licence_info VARCHAR(512) NULL,
  source_attribution VARCHAR(512) NULL,
  presentation_preferences JSON NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_voice_song_personal_workspace FOREIGN KEY (personal_workspace_id) REFERENCES personal_workspaces(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_song_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_song_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_voice_songs_personal_status (personal_workspace_id, status, updated_at),
  INDEX idx_voice_songs_church_status (church_id, status, updated_at),
  INDEX idx_voice_songs_global_status (is_global, status, title),
  INDEX idx_voice_songs_type (song_type)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS voice_song_sections (
  id CHAR(36) PRIMARY KEY,
  song_id CHAR(36) NOT NULL,
  section_type VARCHAR(64) NOT NULL DEFAULT 'verse',
  label VARCHAR(128) NOT NULL,
  lyrics LONGTEXT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_voice_song_section_song FOREIGN KEY (song_id) REFERENCES voice_songs(id) ON DELETE CASCADE,
  INDEX idx_voice_song_sections_order (song_id, sort_order)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS voice_song_sequences (
  id CHAR(36) PRIMARY KEY,
  song_id CHAR(36) NOT NULL,
  section_id CHAR(36) NOT NULL,
  sequence_index INT NOT NULL,
  repeat_number INT NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_voice_song_sequence_song FOREIGN KEY (song_id) REFERENCES voice_songs(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_song_sequence_section FOREIGN KEY (section_id) REFERENCES voice_song_sections(id) ON DELETE CASCADE,
  UNIQUE KEY uq_voice_song_sequence_position (song_id, sequence_index),
  INDEX idx_voice_song_sequences_song (song_id, sequence_index)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS voice_song_collections (
  id CHAR(36) PRIMARY KEY,
  personal_workspace_id CHAR(36) NULL,
  church_id CHAR(36) NULL,
  created_by CHAR(36) NULL,
  name VARCHAR(255) NOT NULL,
  collection_type VARCHAR(64) NOT NULL DEFAULT 'collection',
  description TEXT NULL,
  language_code VARCHAR(16) NULL,
  is_global TINYINT(1) NOT NULL DEFAULT 0,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_voice_collection_personal_workspace FOREIGN KEY (personal_workspace_id) REFERENCES personal_workspaces(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_collection_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_collection_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_voice_collections_personal (personal_workspace_id, status, name),
  INDEX idx_voice_collections_church (church_id, status, name),
  INDEX idx_voice_collections_global (is_global, status, name)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS voice_song_collection_items (
  collection_id CHAR(36) NOT NULL,
  song_id CHAR(36) NOT NULL,
  hymn_number VARCHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (collection_id, song_id),
  CONSTRAINT fk_voice_collection_item_collection FOREIGN KEY (collection_id) REFERENCES voice_song_collections(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_collection_item_song FOREIGN KEY (song_id) REFERENCES voice_songs(id) ON DELETE CASCADE,
  INDEX idx_voice_collection_items_song (song_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS voice_song_favourites (
  user_id CHAR(36) NOT NULL,
  song_id CHAR(36) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, song_id),
  CONSTRAINT fk_voice_song_favourite_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_song_favourite_song FOREIGN KEY (song_id) REFERENCES voice_songs(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS voice_song_imports (
  id CHAR(36) PRIMARY KEY,
  personal_workspace_id CHAR(36) NULL,
  church_id CHAR(36) NULL,
  created_by CHAR(36) NULL,
  file_name VARCHAR(255) NULL,
  format VARCHAR(32) NOT NULL,
  total_records INT NOT NULL DEFAULT 0,
  imported_records INT NOT NULL DEFAULT 0,
  duplicate_records INT NOT NULL DEFAULT 0,
  invalid_records INT NOT NULL DEFAULT 0,
  status VARCHAR(32) NOT NULL DEFAULT 'completed',
  details_json JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_voice_song_import_personal_workspace FOREIGN KEY (personal_workspace_id) REFERENCES personal_workspaces(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_song_import_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_song_import_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_voice_song_imports_scope (church_id, personal_workspace_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS voice_media_folders (
  id CHAR(36) PRIMARY KEY,
  personal_workspace_id CHAR(36) NULL,
  church_id CHAR(36) NULL,
  parent_id CHAR(36) NULL,
  created_by CHAR(36) NULL,
  name VARCHAR(255) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_voice_media_folder_personal FOREIGN KEY (personal_workspace_id) REFERENCES personal_workspaces(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_media_folder_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_media_folder_parent FOREIGN KEY (parent_id) REFERENCES voice_media_folders(id) ON DELETE SET NULL,
  CONSTRAINT fk_voice_media_folder_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_voice_media_folders_scope (personal_workspace_id, church_id, status, name)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS voice_media_assets (
  id CHAR(36) PRIMARY KEY,
  personal_workspace_id CHAR(36) NULL,
  church_id CHAR(36) NULL,
  folder_id CHAR(36) NULL,
  created_by CHAR(36) NULL,
  is_global TINYINT(1) NOT NULL DEFAULT 0,
  title VARCHAR(255) NOT NULL,
  description TEXT NULL,
  media_type VARCHAR(32) NOT NULL,
  original_filename VARCHAR(255) NULL,
  storage_key TEXT NULL,
  storage_url TEXT NULL,
  mime_type VARCHAR(128) NULL,
  file_size_bytes BIGINT NULL,
  width INT NULL,
  height INT NULL,
  duration_seconds DECIMAL(12,3) NULL,
  thumbnail_url TEXT NULL,
  source_url TEXT NULL,
  copyright_attribution TEXT NULL,
  tags_json JSON NULL,
  presentation_config JSON NULL,
  processing_status VARCHAR(32) NOT NULL DEFAULT 'ready',
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  is_favourite TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_voice_media_asset_personal FOREIGN KEY (personal_workspace_id) REFERENCES personal_workspaces(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_media_asset_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_media_asset_folder FOREIGN KEY (folder_id) REFERENCES voice_media_folders(id) ON DELETE SET NULL,
  CONSTRAINT fk_voice_media_asset_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_voice_media_assets_scope (personal_workspace_id, church_id, status, created_at),
  INDEX idx_voice_media_assets_type (media_type, status),
  INDEX idx_voice_media_assets_folder (folder_id, status),
  INDEX idx_voice_media_assets_global (is_global, status, title)
) ENGINE=InnoDB;

INSERT IGNORE INTO voice_songs (id, is_global, title, artist, hymn_number, song_type, language_code, source_attribution)
VALUES
  ('00000000-0000-0000-0000-000000000001', 1, 'Amazing Grace', 'John Newton', NULL, 'hymn', 'en', 'Public-domain hymn'),
  ('00000000-0000-0000-0000-000000000002', 1, 'How Great Thou Art', 'Carl Boberg', NULL, 'hymn', 'en', 'Public-domain hymn');

INSERT IGNORE INTO voice_song_sections (id, song_id, section_type, label, lyrics, sort_order)
VALUES
  ('00000000-0000-0000-0001-000000000001', '00000000-0000-0000-0000-000000000001', 'verse', 'Verse 1', 'Amazing grace! How sweet the sound\nThat saved a wretch like me!\nI once was lost, but now am found;\nWas blind, but now I see.', 0),
  ('00000000-0000-0000-0001-000000000002', '00000000-0000-0000-0000-000000000001', 'verse', 'Verse 2', 'Twas grace that taught my heart to fear,\nAnd grace my fears relieved;\nHow precious did that grace appear\nThe hour I first believed.', 1),
  ('00000000-0000-0000-0002-000000000001', '00000000-0000-0000-0000-000000000002', 'verse', 'Verse 1', 'O Lord my God, when I in awesome wonder\nConsider all the worlds Thy hands have made,\nI see the stars, I hear the rolling thunder,\nThy power throughout the universe displayed.', 0),
  ('00000000-0000-0000-0002-000000000002', '00000000-0000-0000-0000-000000000002', 'chorus', 'Chorus', 'Then sings my soul, my Saviour God, to Thee:\nHow great Thou art, how great Thou art!', 1);

INSERT IGNORE INTO voice_song_sequences (id, song_id, section_id, sequence_index, repeat_number)
VALUES
  ('00000000-0000-0000-0010-000000000001', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0001-000000000001', 0, 1),
  ('00000000-0000-0000-0010-000000000002', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0001-000000000002', 1, 1),
  ('00000000-0000-0000-0020-000000000001', '00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0002-000000000001', 0, 1),
  ('00000000-0000-0000-0020-000000000002', '00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0002-000000000002', 1, 1);

INSERT IGNORE INTO voice_song_collections (id, is_global, name, collection_type, description, language_code)
VALUES ('00000000-0000-0000-0100-000000000001', 1, 'Public Domain Hymns', 'hymnal', 'Starter public-domain hymn collection.', 'en');

INSERT IGNORE INTO voice_song_collection_items (collection_id, song_id, hymn_number)
VALUES
  ('00000000-0000-0000-0100-000000000001', '00000000-0000-0000-0000-000000000001', '1'),
  ('00000000-0000-0000-0100-000000000001', '00000000-0000-0000-0000-000000000002', '2');

INSERT IGNORE INTO schema_migrations (version, description)
VALUES ('2026-12-06-voice-songs-hymns', 'Shema Voice songs, sections, collections, favourites and import history');

UPDATE voice_songs SET hymn_number = NULL WHERE is_global = 1;
