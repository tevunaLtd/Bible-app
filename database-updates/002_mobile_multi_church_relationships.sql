-- Shema mobile multi-church relationship foundation
-- Safe to run through phpMyAdmin. This update only creates a new table.
-- It does not drop, truncate or replace any production data.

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
