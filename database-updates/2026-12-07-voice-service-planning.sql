-- Shema Voice service planning and presentation persistence.
-- Safe incremental migration: creates only new tables and never drops existing data.

CREATE TABLE IF NOT EXISTS voice_services (
  id CHAR(36) PRIMARY KEY,
  personal_workspace_id CHAR(36) NULL,
  church_id CHAR(36) NULL,
  branch_id CHAR(36) NULL,
  created_by CHAR(36) NULL,
  recurrence_parent_id CHAR(36) NULL,
  occurrence_key VARCHAR(64) NULL,
  title VARCHAR(255) NOT NULL,
  service_type VARCHAR(64) NOT NULL DEFAULT 'worship',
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
  CONSTRAINT fk_voice_service_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_voice_service_parent FOREIGN KEY (recurrence_parent_id) REFERENCES voice_services(id) ON DELETE CASCADE,
  UNIQUE KEY uq_voice_service_occurrence (recurrence_parent_id, occurrence_key),
  INDEX idx_voice_services_personal (personal_workspace_id, status, scheduled_start),
  INDEX idx_voice_services_church (church_id, branch_id, status, scheduled_start),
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

CREATE TABLE IF NOT EXISTS voice_service_templates (
  id CHAR(36) PRIMARY KEY,
  personal_workspace_id CHAR(36) NULL,
  church_id CHAR(36) NULL,
  created_by CHAR(36) NULL,
  name VARCHAR(255) NOT NULL,
  service_type VARCHAR(64) NOT NULL DEFAULT 'worship',
  description TEXT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_voice_template_personal FOREIGN KEY (personal_workspace_id) REFERENCES personal_workspaces(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_template_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_template_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_voice_templates_scope (personal_workspace_id, church_id, status, name)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS voice_service_template_items (
  id CHAR(36) PRIMARY KEY,
  template_id CHAR(36) NOT NULL,
  sequence_no INT NOT NULL DEFAULT 1,
  item_type VARCHAR(64) NOT NULL DEFAULT 'instruction',
  title VARCHAR(255) NOT NULL,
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
  service_id CHAR(36) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'standby',
  current_item_id CHAR(36) NULL,
  live_item_id CHAR(36) NULL,
  started_at DATETIME NULL,
  ended_at DATETIME NULL,
  created_by CHAR(36) NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_voice_presentation_service FOREIGN KEY (service_id) REFERENCES voice_services(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_presentation_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE KEY uq_voice_presentation_service (service_id),
  INDEX idx_voice_presentation_status (status, updated_at)
) ENGINE=InnoDB;
