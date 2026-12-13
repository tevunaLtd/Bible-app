-- Shema Communication Centre foundation
-- Safe to run on an existing production database. No existing table is dropped or truncated.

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

INSERT IGNORE INTO schema_migrations (version, description)
VALUES ('2026-12-06-communication-centre', 'Communication Centre campaigns, audiences, recipients and templates');
