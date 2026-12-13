-- Shema Web registration recovery and auth rate limiting.
-- Safe for phpMyAdmin. No production records are dropped or truncated.

SET @schema_sql = (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE profiles ADD COLUMN last_workspace_id VARCHAR(255) NULL',
    'SELECT 1'
  )
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'profiles'
    AND column_name = 'last_workspace_id'
);
PREPARE schema_stmt FROM @schema_sql;
EXECUTE schema_stmt;
DEALLOCATE PREPARE schema_stmt;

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

-- Backfill the product layer for users created before product entitlements
-- existed. INSERT IGNORE makes this safe to re-run and does not alter access
-- already granted by a newer entitlement row.
INSERT IGNORE INTO user_product_entitlements
  (id, user_id, product_code, status, source, starts_at)
SELECT UUID(), p.id, 'church_management', 'active', 'legacy_tenant', NOW()
FROM profiles p
JOIN users u ON u.id = p.id
WHERE (p.org_id IS NOT NULL OR p.church_id IS NOT NULL)
  AND u.account_status <> 'suspended';

INSERT IGNORE INTO user_product_entitlements
  (id, user_id, product_code, status, source, starts_at)
SELECT UUID(), w.user_id, 'voice', 'active', 'legacy_workspace', NOW()
FROM personal_workspaces w
JOIN users u ON u.id = w.user_id
WHERE w.workspace_type = 'personal_voice'
  AND w.status = 'active'
  AND u.account_status <> 'suspended';

INSERT IGNORE INTO schema_migrations (version, description)
VALUES ('2026-12-05-registration-recovery', 'Persist registration recovery state and database-backed authentication rate limits');
