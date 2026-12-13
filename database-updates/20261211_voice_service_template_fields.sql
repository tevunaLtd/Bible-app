-- SV-004 template editor fields
-- Apply once in the active Shema database. This is additive and does not alter
-- existing template or service records.

SET @has_default_theme := (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'voice_service_templates'
    AND column_name = 'default_theme'
);
SET @sql := IF(
  @has_default_theme = 0,
  'ALTER TABLE voice_service_templates ADD COLUMN default_theme VARCHAR(64) NULL AFTER description',
  'SELECT 1'
);
PREPARE shema_template_field_stmt FROM @sql;
EXECUTE shema_template_field_stmt;
DEALLOCATE PREPARE shema_template_field_stmt;
