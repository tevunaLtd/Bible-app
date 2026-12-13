CREATE DATABASE IF NOT EXISTS shema CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE shema;

CREATE TABLE IF NOT EXISTS users (
  id CHAR(36) PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  phone VARCHAR(64) NULL,
  country VARCHAR(128) NULL,
  region VARCHAR(128) NULL,
  city VARCHAR(128) NULL,
  address TEXT NULL,
  password_hash VARCHAR(255) NOT NULL,
  email_confirmed_at DATETIME NULL,
  account_status VARCHAR(32) NOT NULL DEFAULT 'active',
  last_login_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS onboarding_purposes (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  purpose VARCHAR(64) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'not_started',
  workspace_type VARCHAR(64) NULL,
  workspace_id VARCHAR(160) NULL,
  metadata_json JSON NULL,
  started_at DATETIME NULL,
  completed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_onboarding_purpose_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE KEY uq_onboarding_user_purpose (user_id, purpose),
  INDEX idx_onboarding_user_status (user_id, status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS personal_workspaces (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  name VARCHAR(255) NOT NULL,
  workspace_type VARCHAR(64) NOT NULL DEFAULT 'personal_voice',
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_personal_workspace_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE KEY uq_personal_workspace_user_type (user_id, workspace_type),
  INDEX idx_personal_workspace_user (user_id, status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS user_product_entitlements (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  product_code VARCHAR(64) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  source VARCHAR(64) NOT NULL DEFAULT 'registration',
  starts_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ends_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_product_entitlement_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE KEY uq_product_entitlement_user_product (user_id, product_code),
  INDEX idx_product_entitlement_user_status (user_id, status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS organizations (
  id CHAR(36) PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  slug VARCHAR(255) NOT NULL UNIQUE,
  logo_url TEXT NULL,
  organization_type VARCHAR(64) NOT NULL DEFAULT 'church',
  description TEXT NULL,
  country_code CHAR(2) NULL,
  country VARCHAR(128) NULL,
  region VARCHAR(128) NULL,
  city VARCHAR(128) NULL,
  address TEXT NULL,
  postal_code VARCHAR(32) NULL,
  timezone VARCHAR(64) NULL,
  contact_email VARCHAR(255) NULL,
  phone VARCHAR(64) NULL,
  website_url VARCHAR(512) NULL,
  primary_contact_name VARCHAR(255) NULL,
  primary_contact_email VARCHAR(255) NULL,
  primary_contact_phone VARCHAR(64) NULL,
  billing_currency CHAR(3) NOT NULL DEFAULT 'NGN',
  platform_status VARCHAR(32) NOT NULL DEFAULT 'active',
  suspended_at DATETIME NULL,
  suspended_by CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_organizations_status (platform_status),
  INDEX idx_organizations_country (country_code, country),
  INDEX idx_analytics_organizations_created (created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS churches (
  id CHAR(36) PRIMARY KEY,
  org_id CHAR(36) NOT NULL,
  name VARCHAR(255) NOT NULL,
  slug VARCHAR(255) NOT NULL UNIQUE,
  logo_url TEXT NULL,
  description TEXT NULL,
  contact_email VARCHAR(255) NULL,
  phone VARCHAR(64) NULL,
  website_url VARCHAR(512) NULL,
  country_code CHAR(2) NULL,
  country VARCHAR(128) NULL,
  region VARCHAR(128) NULL,
  city VARCHAR(128) NULL,
  address TEXT NULL,
  postal_code VARCHAR(32) NULL,
  timezone VARCHAR(64) NULL,
  billing_currency CHAR(3) NULL,
  primary_color VARCHAR(16) NOT NULL DEFAULT '#d4af37',
  bg_color VARCHAR(16) NOT NULL DEFAULT '#0d1b2a',
  text_color VARCHAR(16) NOT NULL DEFAULT '#f5ead6',
  default_translation VARCHAR(64) NOT NULL DEFAULT 'kjv',
  anthropic_key TEXT NULL,
  apibible_key TEXT NULL,
  platform_status VARCHAR(32) NOT NULL DEFAULT 'active',
  suspended_at DATETIME NULL,
  suspended_by CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_church_org FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE,
  INDEX idx_churches_org (org_id),
  INDEX idx_churches_status (platform_status),
  INDEX idx_churches_country (country_code, country),
  INDEX idx_analytics_churches_created (created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS voice_songs (
  id CHAR(36) PRIMARY KEY,
  personal_workspace_id CHAR(36) NULL,
  church_id CHAR(36) NULL,
  organisation_id CHAR(36) NULL,
  created_by CHAR(36) NULL,
  is_global TINYINT(1) NOT NULL DEFAULT 0,
  title VARCHAR(255) NOT NULL,
  alternative_title VARCHAR(255) NULL,
  first_line VARCHAR(512) NULL,
  artist VARCHAR(255) NULL,
  tune_name VARCHAR(255) NULL,
  hymn_number VARCHAR(64) NULL,
  song_type VARCHAR(64) NOT NULL DEFAULT 'song',
  language_code VARCHAR(16) NOT NULL DEFAULT 'en',
  musical_key VARCHAR(16) NULL,
  bpm DECIMAL(6,2) NULL,
  tags_json JSON NULL,
  copyright_info VARCHAR(512) NULL,
  copyright_owner VARCHAR(255) NULL,
  copyright_notice VARCHAR(512) NULL,
  licence_info VARCHAR(512) NULL,
  ccli_song_number VARCHAR(64) NULL,
  rights_status VARCHAR(32) NOT NULL DEFAULT 'unknown',
  source_attribution VARCHAR(512) NULL,
  presentation_preferences JSON NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_voice_song_personal_workspace FOREIGN KEY (personal_workspace_id) REFERENCES personal_workspaces(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_song_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_song_organisation FOREIGN KEY (organisation_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_song_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_voice_songs_personal_status (personal_workspace_id, status, updated_at),
  INDEX idx_voice_songs_church_status (church_id, status, updated_at),
  INDEX idx_voice_songs_organisation_status (organisation_id, status, updated_at),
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
  organisation_id CHAR(36) NULL,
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
  CONSTRAINT fk_voice_collection_organisation FOREIGN KEY (organisation_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_collection_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_voice_collections_personal (personal_workspace_id, status, name),
  INDEX idx_voice_collections_church (church_id, status, name),
  INDEX idx_voice_collections_organisation (organisation_id, status, name),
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
  organisation_id CHAR(36) NULL,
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
  CONSTRAINT fk_voice_song_import_organisation FOREIGN KEY (organisation_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_song_import_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_voice_song_imports_scope (organisation_id, church_id, personal_workspace_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS profiles (
  id CHAR(36) PRIMARY KEY,
  org_id CHAR(36) NULL,
  church_id CHAR(36) NULL,
  role VARCHAR(64) NOT NULL DEFAULT 'operator',
  full_name VARCHAR(255) NULL,
  last_workspace_id VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_profile_user FOREIGN KEY (id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_profile_org FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE SET NULL,
  CONSTRAINT fk_profile_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE SET NULL,
  INDEX idx_profiles_org (org_id),
  INDEX idx_profiles_church (church_id),
  INDEX idx_profiles_role (role),
  INDEX idx_analytics_profiles_created_role (created_at, role)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS voice_media_folders (
  id CHAR(36) PRIMARY KEY,
  personal_workspace_id CHAR(36) NULL,
  church_id CHAR(36) NULL,
  organisation_id CHAR(36) NULL,
  parent_id CHAR(36) NULL,
  created_by CHAR(36) NULL,
  name VARCHAR(255) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_voice_media_folder_personal FOREIGN KEY (personal_workspace_id) REFERENCES personal_workspaces(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_media_folder_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_media_folder_organisation FOREIGN KEY (organisation_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_media_folder_parent FOREIGN KEY (parent_id) REFERENCES voice_media_folders(id) ON DELETE SET NULL,
  CONSTRAINT fk_voice_media_folder_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_voice_media_folders_scope (organisation_id, personal_workspace_id, church_id, status, name)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS voice_media_assets (
  id CHAR(36) PRIMARY KEY,
  personal_workspace_id CHAR(36) NULL,
  church_id CHAR(36) NULL,
  organisation_id CHAR(36) NULL,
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
  CONSTRAINT fk_voice_media_asset_organisation FOREIGN KEY (organisation_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_media_asset_folder FOREIGN KEY (folder_id) REFERENCES voice_media_folders(id) ON DELETE SET NULL,
  CONSTRAINT fk_voice_media_asset_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_voice_media_assets_scope (organisation_id, personal_workspace_id, church_id, status, created_at),
  INDEX idx_voice_media_assets_type (media_type, status),
  INDEX idx_voice_media_assets_folder (folder_id, status),
  INDEX idx_voice_media_assets_global (is_global, status, title)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS voice_services (
  id CHAR(36) PRIMARY KEY,
  personal_workspace_id CHAR(36) NULL,
  church_id CHAR(36) NULL,
  organisation_id CHAR(36) NULL,
  branch_id CHAR(36) NULL,
  created_by CHAR(36) NULL,
  recurrence_parent_id CHAR(36) NULL,
  occurrence_key VARCHAR(64) NULL,
  title VARCHAR(255) NOT NULL,
  service_type VARCHAR(64) NOT NULL DEFAULT 'worship',
  description TEXT NULL,
  scheduled_start DATETIME NULL,
  duration_minutes INT NULL,
  timezone VARCHAR(64) NULL,
  theme VARCHAR(255) NULL,
  preacher VARCHAR(255) NULL,
  notes TEXT NULL,
  recurrence_rule JSON NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'draft',
  started_at DATETIME NULL,
  ended_at DATETIME NULL,
  last_opened_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_voice_service_personal FOREIGN KEY (personal_workspace_id) REFERENCES personal_workspaces(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_service_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_service_organisation FOREIGN KEY (organisation_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_service_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_voice_service_parent FOREIGN KEY (recurrence_parent_id) REFERENCES voice_services(id) ON DELETE CASCADE,
  UNIQUE KEY uq_voice_service_occurrence (recurrence_parent_id, occurrence_key),
  INDEX idx_voice_services_personal (personal_workspace_id, status, scheduled_start),
  INDEX idx_voice_services_church (church_id, branch_id, status, scheduled_start),
  INDEX idx_voice_services_organisation (organisation_id, status, scheduled_start),
  INDEX idx_voice_services_recurrence (recurrence_parent_id, scheduled_start)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS voice_service_items (
  id CHAR(36) PRIMARY KEY,
  service_id CHAR(36) NOT NULL,
  sequence_no INT NOT NULL DEFAULT 1,
  item_type VARCHAR(64) NOT NULL DEFAULT 'instruction',
  title VARCHAR(255) NOT NULL,
  source_id CHAR(36) NULL,
  content_json JSON NULL,
  duration_minutes INT NULL,
  audience_visible TINYINT(1) NOT NULL DEFAULT 1,
  operator_only TINYINT(1) NOT NULL DEFAULT 0,
  status VARCHAR(32) NOT NULL DEFAULT 'planned',
  created_by CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_voice_service_item_service FOREIGN KEY (service_id) REFERENCES voice_services(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_service_item_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE KEY uq_voice_service_item_sequence (service_id, sequence_no),
  INDEX idx_voice_service_items_service (service_id, sequence_no)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS voice_service_recurrence_exceptions (
  id CHAR(36) NOT NULL PRIMARY KEY,
  series_id CHAR(36) NOT NULL,
  occurrence_key VARCHAR(64) NOT NULL,
  action VARCHAR(32) NOT NULL DEFAULT 'skip',
  scheduled_start DATETIME NULL,
  override_json JSON NULL,
  created_by CHAR(36) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_voice_recurrence_exception_series FOREIGN KEY (series_id) REFERENCES voice_services(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_recurrence_exception_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE KEY uq_voice_recurrence_exception (series_id, occurrence_key),
  INDEX idx_voice_recurrence_exception_series (series_id, action)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS voice_service_templates (
  id CHAR(36) PRIMARY KEY,
  personal_workspace_id CHAR(36) NULL,
  church_id CHAR(36) NULL,
  organisation_id CHAR(36) NULL,
  created_by CHAR(36) NULL,
  name VARCHAR(255) NOT NULL,
  service_type VARCHAR(64) NOT NULL DEFAULT 'worship',
  description TEXT NULL,
  default_theme VARCHAR(64) NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_voice_template_personal FOREIGN KEY (personal_workspace_id) REFERENCES personal_workspaces(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_template_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_template_organisation FOREIGN KEY (organisation_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_template_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_voice_templates_scope (organisation_id, personal_workspace_id, church_id, status, name)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS voice_service_template_items (
  id CHAR(36) PRIMARY KEY,
  template_id CHAR(36) NOT NULL,
  sequence_no INT NOT NULL DEFAULT 1,
  item_type VARCHAR(64) NOT NULL DEFAULT 'instruction',
  title VARCHAR(255) NOT NULL,
  source_id CHAR(36) NULL,
  content_json JSON NULL,
  duration_minutes INT NULL,
  audience_visible TINYINT(1) NOT NULL DEFAULT 1,
  operator_only TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_voice_template_item_template FOREIGN KEY (template_id) REFERENCES voice_service_templates(id) ON DELETE CASCADE,
  UNIQUE KEY uq_voice_template_item_sequence (template_id, sequence_no)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS voice_presentation_sessions (
  id CHAR(36) PRIMARY KEY,
  service_id CHAR(36) NULL,
  workspace_type VARCHAR(32) NULL,
  workspace_id VARCHAR(160) NULL,
  session_key VARCHAR(160) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'standby',
  presentation_mode VARCHAR(32) NOT NULL DEFAULT 'ad_hoc',
  output_status VARCHAR(32) NOT NULL DEFAULT 'standby',
  current_item_id CHAR(36) NULL,
  live_item_id CHAR(36) NULL,
  state_json JSON NULL,
  state_revision BIGINT UNSIGNED NOT NULL DEFAULT 0,
  projection_token_hash CHAR(64) NULL,
  started_at DATETIME NULL,
  ended_at DATETIME NULL,
  created_by CHAR(36) NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_voice_presentation_service FOREIGN KEY (service_id) REFERENCES voice_services(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_presentation_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE KEY uq_voice_presentation_service (service_id),
  UNIQUE KEY uq_voice_presentation_session_key (session_key),
  INDEX idx_voice_presentation_workspace (workspace_type, workspace_id, status, updated_at),
  INDEX idx_voice_presentation_status (status, updated_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS voice_presentation_themes (
  id CHAR(36) PRIMARY KEY,
  personal_workspace_id CHAR(36) NULL,
  church_id CHAR(36) NULL,
  organisation_id CHAR(36) NULL,
  created_by CHAR(36) NULL,
  name VARCHAR(255) NOT NULL,
  description TEXT NULL,
  background_color VARCHAR(32) NOT NULL DEFAULT '#0D1B2A',
  text_color VARCHAR(32) NOT NULL DEFAULT '#F5EAD6',
  accent_color VARCHAR(32) NOT NULL DEFAULT '#83D3E7',
  font_family VARCHAR(128) NOT NULL DEFAULT 'system-ui',
  font_size VARCHAR(32) NOT NULL DEFAULT '3',
  text_alignment VARCHAR(16) NOT NULL DEFAULT 'center',
  reference_position VARCHAR(16) NOT NULL DEFAULT 'top',
  background_url TEXT NULL,
  overlay_color VARCHAR(32) NULL,
  safe_margin VARCHAR(32) NOT NULL DEFAULT '8vw',
  is_global TINYINT(1) NOT NULL DEFAULT 0,
  is_default TINYINT(1) NOT NULL DEFAULT 0,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_voice_theme_personal FOREIGN KEY (personal_workspace_id) REFERENCES personal_workspaces(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_theme_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_theme_organisation FOREIGN KEY (organisation_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_theme_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_voice_themes_scope (organisation_id, personal_workspace_id, church_id, status, name),
  INDEX idx_voice_themes_global (is_global, status, name)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS live_sessions (
  id CHAR(36) PRIMARY KEY,
  church_id CHAR(36) NOT NULL,
  branch_id CHAR(36) NULL,
  verse_text LONGTEXT NULL,
  verse_reference VARCHAR(255) NULL,
  translation_name VARCHAR(128) NULL,
  verses JSON NULL,
  is_cleared TINYINT(1) NOT NULL DEFAULT 0,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_live_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_live_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL,
  UNIQUE KEY uq_live_session_scope (church_id, branch_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS sermons (
  id CHAR(36) PRIMARY KEY,
  church_id CHAR(36) NOT NULL,
  branch_id CHAR(36) NULL,
  title VARCHAR(255) NOT NULL DEFAULT 'Untitled Sermon',
  preacher VARCHAR(255) NULL,
  sermon_date DATE NOT NULL,
  notes LONGTEXT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'draft',
  reviewed_by CHAR(36) NULL,
  reviewed_at DATETIME NULL,
  published_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_sermon_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_sermon_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL,
  CONSTRAINT fk_sermon_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_sermons_church_date (church_id, sermon_date, created_at),
  INDEX idx_sermons_status (status, published_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS sermon_verses (
  id CHAR(36) PRIMARY KEY,
  sermon_id CHAR(36) NOT NULL,
  reference VARCHAR(255) NOT NULL,
  book VARCHAR(128) NULL,
  chapter INT NULL,
  verse_start INT NULL,
  verse_end INT NULL,
  verse_text LONGTEXT NULL,
  verses JSON NULL,
  translation_name VARCHAR(128) NULL,
  displayed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_verse_sermon FOREIGN KEY (sermon_id) REFERENCES sermons(id) ON DELETE CASCADE,
  INDEX idx_sermon_verses_sermon (sermon_id, displayed_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS sermon_media (
  id CHAR(36) PRIMARY KEY,
  sermon_id CHAR(36) NOT NULL,
  church_id CHAR(36) NOT NULL,
  branch_id CHAR(36) NULL,
  media_type VARCHAR(32) NOT NULL DEFAULT 'audio',
  file_name VARCHAR(255) NULL,
  mime_type VARCHAR(128) NULL,
  storage_url TEXT NULL,
  duration_seconds INT NULL,
  file_size_bytes BIGINT NULL,
  processing_status VARCHAR(32) NOT NULL DEFAULT 'pending',
  publication_status VARCHAR(32) NOT NULL DEFAULT 'private',
  published_at DATETIME NULL,
  published_by CHAR(36) NULL,
  notes TEXT NULL,
  created_by CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_sermon_media_sermon FOREIGN KEY (sermon_id) REFERENCES sermons(id) ON DELETE CASCADE,
  CONSTRAINT fk_sermon_media_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_sermon_media_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL,
  CONSTRAINT fk_sermon_media_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_sermon_media_publisher FOREIGN KEY (published_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_sermon_media_sermon (sermon_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS sermon_transcripts (
  id CHAR(36) PRIMARY KEY,
  sermon_id CHAR(36) NOT NULL,
  media_id CHAR(36) NULL,
  church_id CHAR(36) NOT NULL,
  branch_id CHAR(36) NULL,
  transcript_text LONGTEXT NOT NULL,
  language_code VARCHAR(16) NOT NULL DEFAULT 'en',
  source VARCHAR(32) NOT NULL DEFAULT 'manual',
  status VARCHAR(32) NOT NULL DEFAULT 'draft',
  created_by CHAR(36) NULL,
  approved_by CHAR(36) NULL,
  approved_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_sermon_transcript_sermon FOREIGN KEY (sermon_id) REFERENCES sermons(id) ON DELETE CASCADE,
  CONSTRAINT fk_sermon_transcript_media FOREIGN KEY (media_id) REFERENCES sermon_media(id) ON DELETE SET NULL,
  CONSTRAINT fk_sermon_transcript_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_sermon_transcript_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL,
  CONSTRAINT fk_sermon_transcript_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_sermon_transcript_approver FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_sermon_transcript_sermon (sermon_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS sermon_processing_jobs (
  id CHAR(36) PRIMARY KEY,
  sermon_id CHAR(36) NOT NULL,
  transcript_id CHAR(36) NULL,
  church_id CHAR(36) NOT NULL,
  branch_id CHAR(36) NULL,
  job_type VARCHAR(48) NOT NULL,
  provider VARCHAR(32) NOT NULL DEFAULT 'local',
  status VARCHAR(32) NOT NULL DEFAULT 'queued',
  input_json JSON NULL,
  output_json JSON NULL,
  error_message TEXT NULL,
  requested_by CHAR(36) NULL,
  completed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_sermon_job_sermon FOREIGN KEY (sermon_id) REFERENCES sermons(id) ON DELETE CASCADE,
  CONSTRAINT fk_sermon_job_transcript FOREIGN KEY (transcript_id) REFERENCES sermon_transcripts(id) ON DELETE SET NULL,
  CONSTRAINT fk_sermon_job_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_sermon_job_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL,
  CONSTRAINT fk_sermon_job_requester FOREIGN KEY (requested_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_sermon_jobs_sermon (sermon_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS sermon_ai_outputs (
  id CHAR(36) PRIMARY KEY,
  sermon_id CHAR(36) NOT NULL,
  transcript_id CHAR(36) NULL,
  job_id CHAR(36) NULL,
  church_id CHAR(36) NOT NULL,
  branch_id CHAR(36) NULL,
  output_type VARCHAR(48) NOT NULL,
  content LONGTEXT NOT NULL,
  model_name VARCHAR(128) NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'draft',
  generated_by CHAR(36) NULL,
  reviewed_by CHAR(36) NULL,
  reviewed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_sermon_output_sermon FOREIGN KEY (sermon_id) REFERENCES sermons(id) ON DELETE CASCADE,
  CONSTRAINT fk_sermon_output_transcript FOREIGN KEY (transcript_id) REFERENCES sermon_transcripts(id) ON DELETE SET NULL,
  CONSTRAINT fk_sermon_output_job FOREIGN KEY (job_id) REFERENCES sermon_processing_jobs(id) ON DELETE SET NULL,
  CONSTRAINT fk_sermon_output_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_sermon_output_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL,
  CONSTRAINT fk_sermon_output_generator FOREIGN KEY (generated_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_sermon_output_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_sermon_outputs_sermon (sermon_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS church_branches (
  id CHAR(36) PRIMARY KEY,
  church_id CHAR(36) NOT NULL,
  name VARCHAR(255) NOT NULL,
  code VARCHAR(64) NULL,
  address TEXT NULL,
  country_code CHAR(2) NULL,
  country VARCHAR(128) NULL,
  region VARCHAR(128) NULL,
  city VARCHAR(128) NULL,
  phone VARCHAR(64) NULL,
  postal_code VARCHAR(32) NULL,
  latitude DECIMAL(10,7) NULL,
  longitude DECIMAL(10,7) NULL,
  timezone VARCHAR(64) NULL,
  contact_email VARCHAR(255) NULL,
  discoverable TINYINT(1) NOT NULL DEFAULT 1,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_branch_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  INDEX idx_branches_church (church_id),
  INDEX idx_branches_code (code),
  INDEX idx_branches_country (country_code, country, region, city)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS church_memberships (
  id CHAR(36) PRIMARY KEY,
  church_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  member_id CHAR(36) NULL,
  branch_id CHAR(36) NULL,
  membership_role VARCHAR(64) NOT NULL DEFAULT 'member',
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  joined_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_membership (church_id, user_id),
  CONSTRAINT fk_membership_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_membership_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_membership_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS church_mobile_settings (
  church_id CHAR(36) PRIMARY KEY,
  mobile_access_enabled TINYINT(1) NOT NULL DEFAULT 1,
  public_discoverable TINYINT(1) NOT NULL DEFAULT 0,
  self_registration_enabled TINYINT(1) NOT NULL DEFAULT 1,
  existing_activation_enabled TINYINT(1) NOT NULL DEFAULT 1,
  visitor_registration_enabled TINYINT(1) NOT NULL DEFAULT 0,
  membership_approval_mode VARCHAR(32) NOT NULL DEFAULT 'manual',
  branch_selection_mode VARCHAR(32) NOT NULL DEFAULT 'optional',
  require_email_verification TINYINT(1) NOT NULL DEFAULT 0,
  require_phone_verification TINYINT(1) NOT NULL DEFAULT 0,
  discovery_code VARCHAR(32) NULL UNIQUE,
  mobile_welcome_message TEXT NULL,
  public_description TEXT NULL,
  cover_image_url TEXT NULL,
  public_contact_email VARCHAR(255) NULL,
  public_phone VARCHAR(64) NULL,
  website_url VARCHAR(512) NULL,
  social_links_json JSON NULL,
  public_content_mode VARCHAR(32) NOT NULL DEFAULT 'published_only',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_mobile_settings_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  INDEX idx_mobile_settings_discovery (public_discoverable, discovery_code)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS church_invitations (
  id CHAR(36) PRIMARY KEY,
  church_id CHAR(36) NOT NULL,
  branch_id CHAR(36) NULL,
  invitation_token_hash CHAR(64) NOT NULL UNIQUE,
  invitation_type VARCHAR(32) NOT NULL DEFAULT 'membership',
  max_uses INT NULL,
  usage_count INT NOT NULL DEFAULT 0,
  expires_at DATETIME NULL,
  revoked_at DATETIME NULL,
  created_by CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_used_at DATETIME NULL,
  CONSTRAINT fk_invitation_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_invitation_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL,
  CONSTRAINT fk_invitation_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_invitations_church (church_id, revoked_at, expires_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS membership_applications (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  church_id CHAR(36) NOT NULL,
  requested_branch_id CHAR(36) NULL,
  member_id CHAR(36) NULL,
  application_reference VARCHAR(64) NOT NULL UNIQUE,
  application_type VARCHAR(32) NOT NULL DEFAULT 'new_member',
  status VARCHAR(32) NOT NULL DEFAULT 'pending',
  submitted_information_json JSON NULL,
  reviewed_by CHAR(36) NULL,
  reviewed_at DATETIME NULL,
  member_visible_message TEXT NULL,
  internal_review_notes TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_membership_application_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_membership_application_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_membership_application_branch FOREIGN KEY (requested_branch_id) REFERENCES church_branches(id) ON DELETE SET NULL,
  CONSTRAINT fk_membership_application_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_membership_applications_user (user_id, status, created_at),
  INDEX idx_membership_applications_church (church_id, status, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS mobile_church_relationships (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  church_id CHAR(36) NOT NULL,
  branch_id CHAR(36) NULL,
  relationship_type VARCHAR(32) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  is_primary TINYINT(1) NOT NULL DEFAULT 0,
  source VARCHAR(32) NOT NULL DEFAULT 'mobile',
  notes TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_mobile_relationship_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_mobile_relationship_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_mobile_relationship_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL,
  UNIQUE KEY uq_mobile_relationship (user_id, church_id, relationship_type),
  INDEX idx_mobile_relationship_user (user_id, status, relationship_type),
  INDEX idx_mobile_relationship_church (church_id, status, relationship_type),
  INDEX idx_mobile_relationship_primary (user_id, is_primary, status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS membership_activation_challenges (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NULL,
  church_id CHAR(36) NOT NULL,
  branch_id CHAR(36) NULL,
  member_id CHAR(36) NULL,
  challenge_type VARCHAR(32) NOT NULL DEFAULT 'activation',
  contact_hint VARCHAR(255) NULL,
  code_hash CHAR(64) NOT NULL,
  attempts INT NOT NULL DEFAULT 0,
  expires_at DATETIME NOT NULL,
  consumed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_activation_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_activation_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_activation_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL,
  INDEX idx_activation_challenge_lookup (church_id, member_id, challenge_type, consumed_at, expires_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS church_members (
  id CHAR(36) PRIMARY KEY,
  church_id CHAR(36) NOT NULL,
  branch_id CHAR(36) NULL,
  membership_number VARCHAR(64) NULL,
  first_name VARCHAR(128) NOT NULL,
  last_name VARCHAR(128) NOT NULL,
  other_names VARCHAR(255) NULL,
  gender VARCHAR(32) NULL,
  date_of_birth DATE NULL,
  phone VARCHAR(64) NULL,
  email VARCHAR(255) NULL,
  address TEXT NULL,
  household_name VARCHAR(255) NULL,
  emergency_contact_name VARCHAR(255) NULL,
  emergency_contact_phone VARCHAR(64) NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  join_date DATE NULL,
  notes LONGTEXT NULL,
  created_by CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_member_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_member_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL,
  CONSTRAINT fk_member_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_members_church_status (church_id, status),
  INDEX idx_members_branch_status (branch_id, status),
  INDEX idx_members_name (last_name, first_name),
  INDEX idx_members_email (email)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS member_families (
  id CHAR(36) PRIMARY KEY,
  church_id CHAR(36) NOT NULL,
  branch_id CHAR(36) NULL,
  reference_code VARCHAR(64) NULL,
  name VARCHAR(255) NOT NULL,
  primary_contact_member_id CHAR(36) NULL,
  contact_phone VARCHAR(64) NULL,
  contact_email VARCHAR(255) NULL,
  country VARCHAR(128) NULL,
  region VARCHAR(128) NULL,
  city VARCHAR(128) NULL,
  address TEXT NULL,
  declared_adults INT NULL,
  declared_children INT NULL,
  declared_dependants INT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  archived_at DATETIME NULL,
  notes TEXT NULL,
  created_by CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_family_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_family_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL,
  CONSTRAINT fk_family_primary_contact FOREIGN KEY (primary_contact_member_id) REFERENCES church_members(id) ON DELETE SET NULL,
  CONSTRAINT fk_family_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE KEY uq_family_reference (reference_code),
  INDEX idx_families_church (church_id),
  INDEX idx_families_branch (branch_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS member_family_members (
  id CHAR(36) PRIMARY KEY,
  family_id CHAR(36) NOT NULL,
  member_id CHAR(36) NOT NULL,
  relationship VARCHAR(64) NULL,
  is_head TINYINT(1) NOT NULL DEFAULT 0,
  joined_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_family_member (family_id, member_id),
  CONSTRAINT fk_family_member_family FOREIGN KEY (family_id) REFERENCES member_families(id) ON DELETE CASCADE,
  CONSTRAINT fk_family_member_member FOREIGN KEY (member_id) REFERENCES church_members(id) ON DELETE CASCADE,
  INDEX idx_family_members_member (member_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS church_groups (
  id CHAR(36) PRIMARY KEY,
  church_id CHAR(36) NOT NULL,
  branch_id CHAR(36) NULL,
  name VARCHAR(255) NOT NULL,
  group_type VARCHAR(64) NOT NULL DEFAULT 'small_group',
  description TEXT NULL,
  leader_member_id CHAR(36) NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_by CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_group_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_group_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL,
  CONSTRAINT fk_group_leader FOREIGN KEY (leader_member_id) REFERENCES church_members(id) ON DELETE SET NULL,
  CONSTRAINT fk_group_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_groups_church_type (church_id, group_type),
  INDEX idx_groups_branch (branch_id),
  INDEX idx_groups_status (status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS church_group_members (
  id CHAR(36) PRIMARY KEY,
  group_id CHAR(36) NOT NULL,
  member_id CHAR(36) NOT NULL,
  member_role VARCHAR(64) NOT NULL DEFAULT 'member',
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  joined_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_group_member (group_id, member_id),
  CONSTRAINT fk_group_member_group FOREIGN KEY (group_id) REFERENCES church_groups(id) ON DELETE CASCADE,
  CONSTRAINT fk_group_member_member FOREIGN KEY (member_id) REFERENCES church_members(id) ON DELETE CASCADE,
  INDEX idx_group_members_member (member_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS church_events (
  id CHAR(36) PRIMARY KEY,
  church_id CHAR(36) NOT NULL,
  branch_id CHAR(36) NULL,
  title VARCHAR(255) NOT NULL,
  description LONGTEXT NULL,
  event_type VARCHAR(64) NOT NULL DEFAULT 'service',
  starts_at DATETIME NOT NULL,
  ends_at DATETIME NULL,
  location VARCHAR(255) NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'scheduled',
  registration_enabled TINYINT(1) NOT NULL DEFAULT 0,
  registration_capacity INT NULL,
  waitlist_enabled TINYINT(1) NOT NULL DEFAULT 1,
  registration_deadline DATETIME NULL,
  created_by CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_event_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_event_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL,
  CONSTRAINT fk_event_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_events_church_start (church_id, starts_at),
  INDEX idx_events_branch_start (branch_id, starts_at),
  INDEX idx_events_status (status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS event_program_items (
  id CHAR(36) PRIMARY KEY,
  event_id CHAR(36) NOT NULL,
  sequence_no INT NOT NULL DEFAULT 1,
  title VARCHAR(255) NOT NULL,
  item_type VARCHAR(64) NOT NULL DEFAULT 'other',
  leader_member_id CHAR(36) NULL,
  duration_minutes INT NULL,
  notes TEXT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'planned',
  created_by CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_program_event FOREIGN KEY (event_id) REFERENCES church_events(id) ON DELETE CASCADE,
  CONSTRAINT fk_program_leader FOREIGN KEY (leader_member_id) REFERENCES church_members(id) ON DELETE SET NULL,
  CONSTRAINT fk_program_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_program_event_sequence (event_id, sequence_no)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS event_volunteer_assignments (
  id CHAR(36) PRIMARY KEY,
  event_id CHAR(36) NOT NULL,
  member_id CHAR(36) NOT NULL,
  role_title VARCHAR(128) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'assigned',
  notes TEXT NULL,
  created_by CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_event_volunteer_role (event_id, member_id, role_title),
  CONSTRAINT fk_volunteer_event FOREIGN KEY (event_id) REFERENCES church_events(id) ON DELETE CASCADE,
  CONSTRAINT fk_volunteer_member FOREIGN KEY (member_id) REFERENCES church_members(id) ON DELETE CASCADE,
  CONSTRAINT fk_volunteer_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_volunteers_event (event_id),
  INDEX idx_volunteers_status (status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS event_registrations (
  id CHAR(36) PRIMARY KEY,
  event_id CHAR(36) NOT NULL,
  church_id CHAR(36) NOT NULL,
  branch_id CHAR(36) NULL,
  member_id CHAR(36) NULL,
  guest_name VARCHAR(255) NULL,
  guest_email VARCHAR(255) NULL,
  guest_phone VARCHAR(64) NULL,
  registration_code VARCHAR(32) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'registered',
  checked_in_at DATETIME NULL,
  notes TEXT NULL,
  created_by CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_registration_event FOREIGN KEY (event_id) REFERENCES church_events(id) ON DELETE CASCADE,
  CONSTRAINT fk_registration_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_registration_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL,
  CONSTRAINT fk_registration_member FOREIGN KEY (member_id) REFERENCES church_members(id) ON DELETE SET NULL,
  CONSTRAINT fk_registration_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_event_registrations_event_status (event_id, status),
  INDEX idx_event_registrations_email (event_id, guest_email),
  UNIQUE KEY uq_event_registration_code (registration_code)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS giving_categories (
  id CHAR(36) PRIMARY KEY,
  church_id CHAR(36) NOT NULL,
  name VARCHAR(128) NOT NULL,
  description TEXT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_giving_category (church_id, name),
  CONSTRAINT fk_giving_category_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  INDEX idx_giving_categories_church (church_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS giving_records (
  id CHAR(36) PRIMARY KEY,
  church_id CHAR(36) NOT NULL,
  branch_id CHAR(36) NULL,
  member_id CHAR(36) NULL,
  category_id CHAR(36) NULL,
  amount_minor BIGINT NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'NGN',
  giving_method VARCHAR(32) NOT NULL DEFAULT 'cash',
  giving_date DATE NOT NULL,
  reference VARCHAR(128) NULL,
  notes TEXT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'recorded',
  recorded_by CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_giving_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_giving_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL,
  CONSTRAINT fk_giving_member FOREIGN KEY (member_id) REFERENCES church_members(id) ON DELETE SET NULL,
  CONSTRAINT fk_giving_category FOREIGN KEY (category_id) REFERENCES giving_categories(id) ON DELETE SET NULL,
  CONSTRAINT fk_giving_recorder FOREIGN KEY (recorded_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_giving_church_date (church_id, giving_date),
  INDEX idx_giving_branch_date (branch_id, giving_date),
  INDEX idx_giving_status (status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS finance_accounts (
  id CHAR(36) PRIMARY KEY,
  church_id CHAR(36) NOT NULL,
  branch_id CHAR(36) NULL,
  name VARCHAR(128) NOT NULL,
  account_type VARCHAR(32) NOT NULL DEFAULT 'cash',
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_by CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_finance_account_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_finance_account_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL,
  CONSTRAINT fk_finance_account_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_finance_accounts_church (church_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS finance_transactions (
  id CHAR(36) PRIMARY KEY,
  church_id CHAR(36) NOT NULL,
  branch_id CHAR(36) NULL,
  account_id CHAR(36) NULL,
  giving_id CHAR(36) NULL,
  transaction_type VARCHAR(32) NOT NULL DEFAULT 'expense',
  category VARCHAR(128) NOT NULL,
  amount_minor BIGINT NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'NGN',
  transaction_date DATE NOT NULL,
  description TEXT NULL,
  reference VARCHAR(128) NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'recorded',
  recorded_by CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_finance_transaction_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_finance_transaction_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL,
  CONSTRAINT fk_finance_transaction_account FOREIGN KEY (account_id) REFERENCES finance_accounts(id) ON DELETE SET NULL,
  CONSTRAINT fk_finance_transaction_giving FOREIGN KEY (giving_id) REFERENCES giving_records(id) ON DELETE SET NULL,
  CONSTRAINT fk_finance_transaction_recorder FOREIGN KEY (recorded_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_finance_transactions_church_date (church_id, transaction_date),
  INDEX idx_finance_transactions_type (transaction_type, status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS finance_budgets (
  id CHAR(36) PRIMARY KEY,
  church_id CHAR(36) NOT NULL,
  branch_id CHAR(36) NULL,
  name VARCHAR(255) NOT NULL,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  amount_minor BIGINT NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'NGN',
  status VARCHAR(32) NOT NULL DEFAULT 'draft',
  notes TEXT NULL,
  created_by CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_budget_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_budget_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL,
  CONSTRAINT fk_budget_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_budgets_church_period (church_id, period_start, period_end)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS member_requests (
  id CHAR(36) PRIMARY KEY,
  church_id CHAR(36) NOT NULL,
  branch_id CHAR(36) NULL,
  member_id CHAR(36) NULL,
  requester_user_id CHAR(36) NULL,
  request_type VARCHAR(64) NOT NULL DEFAULT 'general',
  subject VARCHAR(255) NOT NULL,
  details TEXT NULL,
  priority VARCHAR(32) NOT NULL DEFAULT 'normal',
  status VARCHAR(32) NOT NULL DEFAULT 'new',
  assigned_to CHAR(36) NULL,
  resolution_notes TEXT NULL,
  resolved_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_request_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_request_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL,
  CONSTRAINT fk_request_member FOREIGN KEY (member_id) REFERENCES church_members(id) ON DELETE SET NULL,
  CONSTRAINT fk_request_user FOREIGN KEY (requester_user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_request_assignee FOREIGN KEY (assigned_to) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_requests_church_status (church_id, status),
  INDEX idx_requests_member (member_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS member_request_messages (
  id CHAR(36) PRIMARY KEY,
  request_id CHAR(36) NOT NULL,
  sender_user_id CHAR(36) NOT NULL,
  message TEXT NOT NULL,
  visibility VARCHAR(16) NOT NULL DEFAULT 'member',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_request_message_request FOREIGN KEY (request_id) REFERENCES member_requests(id) ON DELETE CASCADE,
  CONSTRAINT fk_request_message_sender FOREIGN KEY (sender_user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_request_messages_request (request_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS notifications (
  id CHAR(36) PRIMARY KEY,
  church_id CHAR(36) NULL,
  branch_id CHAR(36) NULL,
  recipient_user_id CHAR(36) NOT NULL,
  notification_type VARCHAR(64) NOT NULL DEFAULT 'general',
  title VARCHAR(255) NOT NULL,
  body TEXT NOT NULL,
  link_url VARCHAR(512) NULL,
  read_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_notification_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_notification_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL,
  CONSTRAINT fk_notification_recipient FOREIGN KEY (recipient_user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_notifications_recipient (recipient_user_id, read_at, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS notification_preferences (
  user_id CHAR(36) NOT NULL,
  notification_type VARCHAR(64) NOT NULL,
  in_app_enabled TINYINT(1) NOT NULL DEFAULT 1,
  email_enabled TINYINT(1) NOT NULL DEFAULT 0,
  sms_enabled TINYINT(1) NOT NULL DEFAULT 0,
  push_enabled TINYINT(1) NOT NULL DEFAULT 0,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, notification_type),
  CONSTRAINT fk_notification_preference_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS notification_deliveries (
  id CHAR(36) PRIMARY KEY,
  notification_id CHAR(36) NOT NULL,
  recipient_user_id CHAR(36) NOT NULL,
  channel VARCHAR(16) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'pending',
  attempt_count INT NOT NULL DEFAULT 0,
  next_attempt_at DATETIME NULL,
  provider_message_id VARCHAR(255) NULL,
  last_error TEXT NULL,
  sent_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_notification_delivery_notification FOREIGN KEY (notification_id) REFERENCES notifications(id) ON DELETE CASCADE,
  CONSTRAINT fk_notification_delivery_user FOREIGN KEY (recipient_user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE KEY uq_notification_delivery_channel (notification_id, channel),
  INDEX idx_notification_delivery_queue (status, next_attempt_at, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS mobile_devices (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  device_name VARCHAR(255) NULL,
  platform VARCHAR(32) NOT NULL DEFAULT 'unknown',
  push_token TEXT NULL,
  last_seen_at DATETIME NULL,
  revoked_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_mobile_device_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_mobile_devices_user (user_id, revoked_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS mobile_sessions (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  device_id CHAR(36) NULL,
  refresh_token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  last_used_at DATETIME NULL,
  revoked_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_mobile_session_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_mobile_session_device FOREIGN KEY (device_id) REFERENCES mobile_devices(id) ON DELETE SET NULL,
  INDEX idx_mobile_sessions_user (user_id, revoked_at, expires_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS mobile_auth_tokens (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NULL,
  email VARCHAR(255) NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  purpose VARCHAR(32) NOT NULL,
  metadata_json JSON NULL,
  expires_at DATETIME NOT NULL,
  consumed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_mobile_auth_token_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_mobile_auth_tokens_lookup (purpose, email, consumed_at, expires_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS member_account_deletion_requests (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  reason TEXT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'requested',
  reviewed_by CHAR(36) NULL,
  reviewed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_account_deletion_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_account_deletion_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_account_deletion_user (user_id, status, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS church_facilities (
  id CHAR(36) PRIMARY KEY,
  church_id CHAR(36) NOT NULL,
  branch_id CHAR(36) NULL,
  name VARCHAR(255) NOT NULL,
  facility_type VARCHAR(64) NOT NULL DEFAULT 'building',
  address TEXT NULL,
  capacity INT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  notes TEXT NULL,
  created_by CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_facility_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_facility_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL,
  CONSTRAINT fk_facility_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_facilities_church (church_id),
  INDEX idx_facilities_status (status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS church_assets (
  id CHAR(36) PRIMARY KEY,
  church_id CHAR(36) NOT NULL,
  branch_id CHAR(36) NULL,
  facility_id CHAR(36) NULL,
  asset_tag VARCHAR(128) NULL,
  name VARCHAR(255) NOT NULL,
  asset_category VARCHAR(64) NOT NULL DEFAULT 'equipment',
  serial_number VARCHAR(128) NULL,
  condition_status VARCHAR(32) NOT NULL DEFAULT 'good',
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  purchase_date DATE NULL,
  purchase_cost_minor BIGINT NULL,
  notes TEXT NULL,
  created_by CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_asset_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_asset_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL,
  CONSTRAINT fk_asset_facility FOREIGN KEY (facility_id) REFERENCES church_facilities(id) ON DELETE SET NULL,
  CONSTRAINT fk_asset_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_assets_church (church_id),
  INDEX idx_assets_tag (asset_tag),
  INDEX idx_assets_condition (condition_status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS asset_maintenance (
  id CHAR(36) PRIMARY KEY,
  asset_id CHAR(36) NOT NULL,
  maintenance_date DATE NOT NULL,
  description TEXT NOT NULL,
  cost_minor BIGINT NOT NULL DEFAULT 0,
  status VARCHAR(32) NOT NULL DEFAULT 'completed',
  next_due DATE NULL,
  recorded_by CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_maintenance_asset FOREIGN KEY (asset_id) REFERENCES church_assets(id) ON DELETE CASCADE,
  CONSTRAINT fk_maintenance_recorder FOREIGN KEY (recorded_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_maintenance_asset_date (asset_id, maintenance_date)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS attendance_sessions (
  id CHAR(36) PRIMARY KEY,
  church_id CHAR(36) NOT NULL,
  branch_id CHAR(36) NULL,
  event_id CHAR(36) NULL,
  session_date DATE NOT NULL,
  service_name VARCHAR(255) NOT NULL,
  notes TEXT NULL,
  created_by CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_attendance_session_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_attendance_session_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL,
  CONSTRAINT fk_attendance_session_event FOREIGN KEY (event_id) REFERENCES church_events(id) ON DELETE SET NULL,
  CONSTRAINT fk_attendance_session_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_attendance_sessions_church_date (church_id, session_date),
  INDEX idx_attendance_sessions_branch_date (branch_id, session_date)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS attendance_entries (
  id CHAR(36) PRIMARY KEY,
  session_id CHAR(36) NOT NULL,
  member_id CHAR(36) NULL,
  visitor_name VARCHAR(255) NULL,
  visitor_phone VARCHAR(64) NULL,
  visitor_email VARCHAR(255) NULL,
  attendance_status VARCHAR(32) NOT NULL DEFAULT 'present',
  first_visit TINYINT(1) NOT NULL DEFAULT 0,
  follow_up_status VARCHAR(32) NOT NULL DEFAULT 'new',
  follow_up_notes TEXT NULL,
  followed_up_at DATETIME NULL,
  created_by CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_attendance_entry_session FOREIGN KEY (session_id) REFERENCES attendance_sessions(id) ON DELETE CASCADE,
  CONSTRAINT fk_attendance_entry_member FOREIGN KEY (member_id) REFERENCES church_members(id) ON DELETE SET NULL,
  CONSTRAINT fk_attendance_entry_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_attendance_entries_session (session_id),
  INDEX idx_attendance_entries_member (member_id),
  INDEX idx_attendance_entries_follow_up (follow_up_status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS discipleship_tracks (
  id CHAR(36) PRIMARY KEY,
  church_id CHAR(36) NOT NULL,
  branch_id CHAR(36) NULL,
  name VARCHAR(255) NOT NULL,
  category VARCHAR(64) NOT NULL DEFAULT 'training',
  description TEXT NULL,
  duration_weeks INT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_by CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_track_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_track_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL,
  CONSTRAINT fk_track_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_tracks_church (church_id),
  INDEX idx_tracks_status (status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS discipleship_enrollments (
  id CHAR(36) PRIMARY KEY,
  track_id CHAR(36) NOT NULL,
  member_id CHAR(36) NOT NULL,
  mentor_member_id CHAR(36) NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'enrolled',
  started_on DATE NULL,
  completed_on DATE NULL,
  notes TEXT NULL,
  created_by CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_track_enrollment (track_id, member_id),
  CONSTRAINT fk_enrollment_track FOREIGN KEY (track_id) REFERENCES discipleship_tracks(id) ON DELETE CASCADE,
  CONSTRAINT fk_enrollment_member FOREIGN KEY (member_id) REFERENCES church_members(id) ON DELETE CASCADE,
  CONSTRAINT fk_enrollment_mentor FOREIGN KEY (mentor_member_id) REFERENCES church_members(id) ON DELETE SET NULL,
  CONSTRAINT fk_enrollment_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_enrollments_member (member_id),
  INDEX idx_enrollments_status (status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS pastoral_care_cases (
  id CHAR(36) PRIMARY KEY,
  church_id CHAR(36) NOT NULL,
  branch_id CHAR(36) NULL,
  member_id CHAR(36) NOT NULL,
  assigned_to CHAR(36) NULL,
  case_type VARCHAR(64) NOT NULL DEFAULT 'counselling',
  priority VARCHAR(32) NOT NULL DEFAULT 'normal',
  status VARCHAR(32) NOT NULL DEFAULT 'open',
  summary VARCHAR(255) NOT NULL,
  private_notes TEXT NULL,
  next_action TEXT NULL,
  next_follow_up DATE NULL,
  opened_by CHAR(36) NULL,
  resolved_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_care_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_care_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL,
  CONSTRAINT fk_care_member FOREIGN KEY (member_id) REFERENCES church_members(id) ON DELETE CASCADE,
  CONSTRAINT fk_care_assignee FOREIGN KEY (assigned_to) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_care_opener FOREIGN KEY (opened_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_care_church_status (church_id, status),
  INDEX idx_care_follow_up (next_follow_up),
  INDEX idx_care_member (member_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS church_announcements (
  id CHAR(36) PRIMARY KEY,
  church_id CHAR(36) NOT NULL,
  branch_id CHAR(36) NULL,
  title VARCHAR(255) NOT NULL,
  body LONGTEXT NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'draft',
  publish_at DATETIME NULL,
  expires_at DATETIME NULL,
  created_by CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_announcement_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_announcement_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL,
  CONSTRAINT fk_announcement_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_announcements_church_publish (church_id, publish_at),
  INDEX idx_announcements_branch_publish (branch_id, publish_at),
  INDEX idx_announcements_status (status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS permissions (
  id CHAR(36) PRIMARY KEY,
  code VARCHAR(128) NOT NULL UNIQUE,
  description VARCHAR(255) NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS role_permissions (
  role_name VARCHAR(64) NOT NULL,
  permission_id CHAR(36) NOT NULL,
  PRIMARY KEY (role_name, permission_id),
  CONSTRAINT fk_role_permission FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS user_permissions (
  user_id CHAR(36) NOT NULL,
  permission_id CHAR(36) NOT NULL,
  effect VARCHAR(16) NOT NULL DEFAULT 'allow',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, permission_id),
  CONSTRAINT fk_user_permission_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_user_permission_permission FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS access_roles (
  name VARCHAR(64) PRIMARY KEY,
  display_name VARCHAR(128) NOT NULL,
  description VARCHAR(255) NULL,
  scope_type VARCHAR(32) NOT NULL DEFAULT 'church',
  is_system TINYINT(1) NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_by CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_access_role_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_access_roles_scope (scope_type, is_active)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS access_assignments (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  role_name VARCHAR(64) NOT NULL,
  scope_type VARCHAR(32) NOT NULL,
  org_id CHAR(36) NULL,
  church_id CHAR(36) NULL,
  branch_id CHAR(36) NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  starts_at DATETIME NULL,
  ends_at DATETIME NULL,
  created_by CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  revoked_at DATETIME NULL,
  CONSTRAINT fk_access_assignment_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_access_assignment_org FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT fk_access_assignment_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_access_assignment_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE CASCADE,
  CONSTRAINT fk_access_assignment_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_access_assignments_user (user_id, status),
  INDEX idx_access_assignments_scope (org_id, church_id, branch_id, status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS access_invitations (
  id CHAR(36) PRIMARY KEY,
  email VARCHAR(255) NOT NULL,
  full_name VARCHAR(255) NULL,
  phone VARCHAR(64) NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  role_name VARCHAR(64) NOT NULL,
  scope_type VARCHAR(32) NOT NULL,
  org_id CHAR(36) NULL,
  church_id CHAR(36) NULL,
  branch_id CHAR(36) NULL,
  invited_by CHAR(36) NOT NULL,
  expires_at DATETIME NOT NULL,
  accepted_at DATETIME NULL,
  revoked_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_access_invites_email (email, accepted_at, revoked_at),
  INDEX idx_access_invites_expiry (expires_at, accepted_at, revoked_at),
  CONSTRAINT fk_access_invite_creator FOREIGN KEY (invited_by) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  consumed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_password_reset_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_password_reset_lookup (user_id, consumed_at, expires_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS email_verification_tokens (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  consumed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_email_verification_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_email_verification_lookup (user_id, consumed_at, expires_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS access_sessions (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  user_agent VARCHAR(512) NULL,
  ip_address VARCHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  revoked_at DATETIME NULL,
  CONSTRAINT fk_access_session_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_access_sessions_user (user_id, revoked_at, last_seen_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS auth_rate_limits (
  id CHAR(36) PRIMARY KEY,
  action VARCHAR(64) NOT NULL,
  identifier_hash CHAR(64) NOT NULL,
  attempts INT NOT NULL DEFAULT 0,
  window_started_at DATETIME NOT NULL,
  cooldown_until DATETIME NULL,
  blocked_until DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_auth_rate_limit_action_identifier (action, identifier_hash),
  INDEX idx_auth_rate_limit_blocked (blocked_until),
  INDEX idx_auth_rate_limit_updated (updated_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS workspace_support_sessions (
  id CHAR(36) PRIMARY KEY,
  actor_id CHAR(36) NOT NULL,
  organisation_id CHAR(36) NOT NULL,
  church_id CHAR(36) NOT NULL,
  branch_id CHAR(36) NULL,
  reason VARCHAR(500) NOT NULL,
  expires_at DATETIME NOT NULL,
  ended_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_workspace_support_actor FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_workspace_support_org FOREIGN KEY (organisation_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT fk_workspace_support_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_workspace_support_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL,
  INDEX idx_workspace_support_actor (actor_id, ended_at, expires_at),
  INDEX idx_workspace_support_church (church_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS subscription_plans (
  id CHAR(36) PRIMARY KEY,
  code VARCHAR(64) NOT NULL UNIQUE,
  name VARCHAR(255) NOT NULL,
  description TEXT NULL,
  price_minor INT NOT NULL DEFAULT 0,
  currency CHAR(3) NOT NULL DEFAULT 'NGN',
  billing_interval VARCHAR(32) NOT NULL DEFAULT 'month',
  limits_json JSON NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS church_subscriptions (
  id CHAR(36) PRIMARY KEY,
  church_id CHAR(36) NOT NULL,
  plan_id CHAR(36) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'incomplete',
  provider VARCHAR(64) NULL,
  provider_customer_id VARCHAR(255) NULL,
  provider_subscription_id VARCHAR(255) NULL,
  current_period_start DATETIME NULL,
  current_period_end DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_church_subscription (church_id),
  CONSTRAINT fk_subscription_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_subscription_plan FOREIGN KEY (plan_id) REFERENCES subscription_plans(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS subscription_events (
  id CHAR(36) PRIMARY KEY,
  church_id CHAR(36) NULL,
  provider VARCHAR(64) NOT NULL,
  event_type VARCHAR(128) NOT NULL,
  provider_event_id VARCHAR(255) NULL UNIQUE,
  payload_json JSON NULL,
  processed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_subscription_event_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS church_usage_counters (
  id CHAR(36) PRIMARY KEY,
  church_id CHAR(36) NOT NULL,
  metric_key VARCHAR(128) NOT NULL,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  used_value INT NOT NULL DEFAULT 0,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_usage_counter (church_id, metric_key, period_start),
  CONSTRAINT fk_usage_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS activity_logs (
  id CHAR(36) PRIMARY KEY,
  church_id CHAR(36) NULL,
  actor_id CHAR(36) NULL,
  action VARCHAR(128) NOT NULL,
  entity_type VARCHAR(128) NULL,
  entity_id CHAR(36) NULL,
  metadata_json JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_activity_church_created (church_id, created_at),
  CONSTRAINT fk_activity_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE SET NULL,
  CONSTRAINT fk_activity_actor FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS platform_settings (
  id INT PRIMARY KEY,
  subscription_enforcement_enabled TINYINT(1) NOT NULL DEFAULT 0,
  updated_by CHAR(36) NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_platform_setting_user FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS platform_integrations (
  id INT PRIMARY KEY,
  stripe_enabled TINYINT(1) NOT NULL DEFAULT 0,
  stripe_mode VARCHAR(16) NOT NULL DEFAULT 'test',
  stripe_publishable_key VARCHAR(255) NULL,
  stripe_secret_ciphertext TEXT NULL,
  stripe_webhook_ciphertext TEXT NULL,
  transcription_enabled TINYINT(1) NOT NULL DEFAULT 0,
  transcription_model VARCHAR(64) NOT NULL DEFAULT 'gpt-transcribe',
  openai_transcription_ciphertext TEXT NULL,
  updated_by CHAR(36) NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_integration_updater FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

INSERT IGNORE INTO platform_integrations (id, stripe_enabled, stripe_mode) VALUES (1, 0, 'test');

CREATE TABLE IF NOT EXISTS platform_activity_logs (
  id CHAR(36) PRIMARY KEY,
  actor_id CHAR(36) NULL,
  action VARCHAR(128) NOT NULL,
  entity_type VARCHAR(128) NULL,
  entity_id CHAR(36) NULL,
  metadata_json JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_platform_activity_created (created_at),
  CONSTRAINT fk_platform_activity_actor FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

INSERT IGNORE INTO platform_settings (id, subscription_enforcement_enabled) VALUES (1, 0);

CREATE TABLE IF NOT EXISTS communications (
  id CHAR(36) PRIMARY KEY,
  organisation_id CHAR(36) NULL,
  church_id CHAR(36) NULL,
  branch_id CHAR(36) NULL,
  created_by CHAR(36) NOT NULL,
  subject VARCHAR(255) NOT NULL,
  body TEXT NOT NULL,
  category VARCHAR(64) NOT NULL DEFAULT 'general',
  priority VARCHAR(32) NOT NULL DEFAULT 'normal',
  status VARCHAR(32) NOT NULL DEFAULT 'draft',
  channels_json JSON NOT NULL,
  audience_resolution VARCHAR(32) NOT NULL DEFAULT 'at_delivery',
  scheduled_at DATETIME NULL,
  sent_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_communication_organisation FOREIGN KEY (organisation_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT fk_communication_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_communication_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL,
  CONSTRAINT fk_communication_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_communications_scope_status (organisation_id, church_id, status, created_at),
  INDEX idx_communications_schedule (status, scheduled_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS communication_audiences (
  id CHAR(36) PRIMARY KEY,
  communication_id CHAR(36) NOT NULL,
  audience_type VARCHAR(64) NOT NULL,
  target_id CHAR(36) NULL,
  include_mode VARCHAR(16) NOT NULL DEFAULT 'include',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_communication_audience_communication FOREIGN KEY (communication_id) REFERENCES communications(id) ON DELETE CASCADE,
  UNIQUE KEY uq_communication_audience (communication_id, audience_type, target_id, include_mode),
  INDEX idx_communication_audiences_target (audience_type, target_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS communication_recipients (
  id CHAR(36) PRIMARY KEY,
  communication_id CHAR(36) NOT NULL,
  recipient_user_id CHAR(36) NOT NULL,
  channel VARCHAR(16) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'queued',
  failure_reason TEXT NULL,
  delivered_at DATETIME NULL,
  read_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_communication_recipient_communication FOREIGN KEY (communication_id) REFERENCES communications(id) ON DELETE CASCADE,
  CONSTRAINT fk_communication_recipient_user FOREIGN KEY (recipient_user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE KEY uq_communication_recipient_channel (communication_id, recipient_user_id, channel),
  INDEX idx_communication_recipients_status (status, channel, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS communication_templates (
  id CHAR(36) PRIMARY KEY,
  organisation_id CHAR(36) NULL,
  church_id CHAR(36) NULL,
  created_by CHAR(36) NOT NULL,
  name VARCHAR(255) NOT NULL,
  category VARCHAR(64) NOT NULL DEFAULT 'general',
  subject VARCHAR(255) NOT NULL,
  body TEXT NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_communication_template_organisation FOREIGN KEY (organisation_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT fk_communication_template_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_communication_template_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_communication_templates_scope (organisation_id, church_id, is_active)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version VARCHAR(64) PRIMARY KEY,
  description VARCHAR(255) NOT NULL,
  applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

INSERT IGNORE INTO schema_migrations (version, description)
VALUES ('0.1.0-baseline', 'Shema production baseline schema');

INSERT IGNORE INTO schema_migrations (version, description)
VALUES ('2026-12-06-voice-songs-hymns', 'Shema Voice songs, sections, collections, favourites and import history');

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

INSERT IGNORE INTO voice_presentation_themes
  (id, is_global, name, description, background_color, text_color, accent_color, font_family, font_size, text_alignment, reference_position, overlay_color, safe_margin)
VALUES
  ('00000000-0000-0000-0200-000000000001', 1, 'Classic Worship', 'Warm, traditional worship presentation.', '#0D1B2A', '#F5EAD6', '#D4AF37', 'Georgia, serif', '3', 'center', 'top', '#00000066', '8vw'),
  ('00000000-0000-0000-0200-000000000002', 1, 'Minimal Dark', 'Quiet, distraction-free dark presentation.', '#08131F', '#F3F5F8', '#83D3E7', 'system-ui', '3', 'center', 'top', '#00000000', '8vw'),
  ('00000000-0000-0000-0200-000000000003', 1, 'Elegant Scripture', 'Serif-led scripture and hymn display.', '#172A3B', '#FFF9EE', '#A9DFF0', 'Georgia, serif', '3', 'center', 'top', '#00000044', '9vw'),
  ('00000000-0000-0000-0200-000000000004', 1, 'Royal Worship', 'Deep blue with a gold worship accent.', '#101735', '#FFF7D6', '#D4AF37', 'Palatino Linotype, serif', '3', 'center', 'top', '#00000055', '8vw'),
  ('00000000-0000-0000-0200-000000000005', 1, 'Modern Church', 'Clean cyan modern ministry display.', '#0B202A', '#F2FCFF', '#83D3E7', 'system-ui', '3', 'center', 'top', '#00000033', '8vw'),
  ('00000000-0000-0000-0200-000000000006', 1, 'High Contrast', 'Maximum readability for bright rooms and long distance.', '#000000', '#FFFFFF', '#FFFFFF', 'Arial', '4', 'center', 'top', '#00000000', '7vw');

INSERT IGNORE INTO permissions (id, code, description) VALUES
  (UUID(), 'platform.view', 'View the platform command centre'),
  (UUID(), 'platform.support_access', 'Enter an audited elevated tenant support session'),
  (UUID(), 'platform.manage_users', 'Create users and manage user access'),
  (UUID(), 'platform.manage_roles', 'Assign roles and role permissions'),
  (UUID(), 'organizations.manage', 'Create and manage organizations'),
  (UUID(), 'churches.manage', 'Create and manage churches'),
  (UUID(), 'bible.operator', 'Operate live Bible and sermon display'),
  (UUID(), 'sermons.manage', 'Create and manage sermon sessions'),
  (UUID(), 'archive.view', 'View and export sermon archive'),
  (UUID(), 'sermons.review', 'Review and publish sermon records'),
  (UUID(), 'subscriptions.manage', 'View subscription plans and tenant billing'),
  (UUID(), 'platform.settings', 'Manage platform settings'),
  (UUID(), 'branches.manage', 'Manage assigned church branches'),
  (UUID(), 'branch.members.manage', 'Assign users within a branch'),
  (UUID(), 'members.view', 'View church member records'),
  (UUID(), 'members.manage', 'Create and manage church member records'),
  (UUID(), 'events.view', 'View church events'),
  (UUID(), 'events.manage', 'Create and manage church events'),
  (UUID(), 'attendance.view', 'View attendance and visitor records'),
  (UUID(), 'attendance.manage', 'Record attendance and manage visitor follow-up'),
  (UUID(), 'discipleship.view', 'View discipleship tracks and enrolments'),
  (UUID(), 'discipleship.manage', 'Manage discipleship tracks and enrolments'),
  (UUID(), 'care.view', 'View pastoral care cases'),
  (UUID(), 'care.manage', 'Manage pastoral care cases'),
  (UUID(), 'giving.view', 'View church giving records'),
  (UUID(), 'giving.manage', 'Record and manage church giving'),
  (UUID(), 'finance.view', 'View church finance records and reports'),
  (UUID(), 'finance.manage', 'Manage church accounts, expenses, and budgets'),
  (UUID(), 'requests.view', 'View member service requests'),
  (UUID(), 'requests.manage', 'Manage member service requests'),
  (UUID(), 'notifications.view', 'View notifications'),
  (UUID(), 'notifications.manage', 'Manage notifications'),
  (UUID(), 'operations.view', 'View facilities and asset records'),
  (UUID(), 'operations.manage', 'Manage facilities, assets, and maintenance'),
  (UUID(), 'audit.view', 'View church operational audit history'),
  (UUID(), 'audit.manage', 'Manage church audit records'),
  (UUID(), 'announcements.view', 'View church announcements'),
  (UUID(), 'announcements.manage', 'Create and manage church announcements'),
  (UUID(), 'access.view', 'View identity and access records within scope'),
  (UUID(), 'access.manage', 'Create and manage scoped administrators and assignments'),
  (UUID(), 'access.roles.manage', 'Manage permitted roles and role permissions'),
  (UUID(), 'access.audit.view', 'View identity and access audit history');

INSERT IGNORE INTO subscription_plans (id, code, name, description, price_minor, currency, billing_interval)
VALUES
  (UUID(), 'starter', 'Starter', 'For a single church team', 0, 'NGN', 'month'),
  (UUID(), 'growth', 'Growth', 'For growing church networks', 0, 'NGN', 'month'),
  (UUID(), 'enterprise', 'Enterprise', 'For multi-church organizations', 0, 'NGN', 'month');
