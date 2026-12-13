-- Shema Web ministry setup location preferences
-- Safe incremental migration. Does not drop or rewrite production records.

SET @schema_name = DATABASE();

SET @sql = IF(
  (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = @schema_name AND table_name = 'organizations' AND column_name = 'postal_code') = 0,
  'ALTER TABLE organizations ADD COLUMN postal_code VARCHAR(32) NULL AFTER address',
  'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
  (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = @schema_name AND table_name = 'organizations' AND column_name = 'timezone') = 0,
  'ALTER TABLE organizations ADD COLUMN timezone VARCHAR(64) NULL AFTER postal_code',
  'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
