-- Shema additive update: retain phone numbers for web accounts.
-- Run in phpMyAdmin after selecting the Shema database.
-- Safe for production: no records are dropped or truncated.

SET @shema_add_user_phone = (
  SELECT IF(COUNT(*) = 0, 'ALTER TABLE users ADD COLUMN phone VARCHAR(64) NULL AFTER email', 'SELECT 1')
  FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'users' AND column_name = 'phone'
);
PREPARE shema_stmt FROM @shema_add_user_phone;
EXECUTE shema_stmt;
DEALLOCATE PREPARE shema_stmt;
