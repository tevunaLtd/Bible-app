-- Shema Voice Media Library
-- Safe incremental migration for existing installations.
-- Does not drop, truncate or replace production records.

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
