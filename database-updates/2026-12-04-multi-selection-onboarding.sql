-- Shema incremental update: multi-purpose onboarding and personal Voice workspaces
-- Safe to run through phpMyAdmin. No production data is dropped or truncated.

CREATE TABLE IF NOT EXISTS onboarding_purposes (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  purpose VARCHAR(64) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'not_started',
  workspace_type VARCHAR(64) NULL,
  workspace_id CHAR(36) NULL,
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
