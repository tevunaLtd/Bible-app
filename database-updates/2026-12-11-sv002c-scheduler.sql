-- SV-002C: additive recurrence exception storage.
-- Safe to run once in phpMyAdmin; it does not drop or rewrite existing services.
CREATE TABLE IF NOT EXISTS voice_service_recurrence_exceptions (
  id CHAR(36) NOT NULL PRIMARY KEY,
  series_id CHAR(36) NOT NULL,
  occurrence_key VARCHAR(64) NOT NULL,
  action VARCHAR(32) NOT NULL DEFAULT 'skip',
  scheduled_start DATETIME NULL,
  override_json JSON NULL,
  created_by CHAR(36) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_voice_recurrence_exception_series FOREIGN KEY (series_id) REFERENCES voice_services(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_recurrence_exception_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE KEY uq_voice_recurrence_exception (series_id, occurrence_key),
  INDEX idx_voice_recurrence_exception_series (series_id, action)
) ENGINE=InnoDB;
