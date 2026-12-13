-- Shema 0.1.0 compatibility update for databases created by an older release.
-- Run in phpMyAdmin after selecting the Shema database.
-- Additive only: no DROP, TRUNCATE, demo data, or credentials.

CREATE TABLE IF NOT EXISTS schema_migrations (
  version VARCHAR(64) PRIMARY KEY,
  description VARCHAR(255) NOT NULL,
  applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

SET @shema_add_account_status = (
  SELECT IF(COUNT(*) = 0, 'ALTER TABLE users ADD COLUMN account_status VARCHAR(32) NOT NULL DEFAULT ''active''', 'SELECT 1')
  FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'users' AND column_name = 'account_status'
);
PREPARE shema_stmt FROM @shema_add_account_status;
EXECUTE shema_stmt;
DEALLOCATE PREPARE shema_stmt;

SET @shema_add_last_login_at = (
  SELECT IF(COUNT(*) = 0, 'ALTER TABLE users ADD COLUMN last_login_at DATETIME NULL', 'SELECT 1')
  FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'users' AND column_name = 'last_login_at'
);
PREPARE shema_stmt FROM @shema_add_last_login_at;
EXECUTE shema_stmt;
DEALLOCATE PREPARE shema_stmt;

INSERT IGNORE INTO schema_migrations (version, description)
VALUES ('0.1.0-compatibility', 'Compatibility columns required by the 0.1.0 API release');
