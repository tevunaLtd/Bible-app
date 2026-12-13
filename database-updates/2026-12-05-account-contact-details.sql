-- Shema additive update: store complete account contact details.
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

SET @shema_add_user_country = (
  SELECT IF(COUNT(*) = 0, 'ALTER TABLE users ADD COLUMN country VARCHAR(128) NULL AFTER phone', 'SELECT 1')
  FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'users' AND column_name = 'country'
);
PREPARE shema_stmt FROM @shema_add_user_country;
EXECUTE shema_stmt;
DEALLOCATE PREPARE shema_stmt;

SET @shema_add_user_region = (
  SELECT IF(COUNT(*) = 0, 'ALTER TABLE users ADD COLUMN region VARCHAR(128) NULL AFTER country', 'SELECT 1')
  FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'users' AND column_name = 'region'
);
PREPARE shema_stmt FROM @shema_add_user_region;
EXECUTE shema_stmt;
DEALLOCATE PREPARE shema_stmt;

SET @shema_add_user_city = (
  SELECT IF(COUNT(*) = 0, 'ALTER TABLE users ADD COLUMN city VARCHAR(128) NULL AFTER region', 'SELECT 1')
  FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'users' AND column_name = 'city'
);
PREPARE shema_stmt FROM @shema_add_user_city;
EXECUTE shema_stmt;
DEALLOCATE PREPARE shema_stmt;

SET @shema_add_user_address = (
  SELECT IF(COUNT(*) = 0, 'ALTER TABLE users ADD COLUMN address TEXT NULL AFTER city', 'SELECT 1')
  FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'users' AND column_name = 'address'
);
PREPARE shema_stmt FROM @shema_add_user_address;
EXECUTE shema_stmt;
DEALLOCATE PREPARE shema_stmt;
