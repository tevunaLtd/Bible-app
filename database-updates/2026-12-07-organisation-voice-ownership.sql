-- Shema Voice organisation-owned workspace support.
-- Additive migration: does not drop, truncate, copy or rewrite existing records.
-- Existing personal rows keep personal_workspace_id; existing church rows keep church_id.
-- New organisation Voice rows use organisation_id.

DELIMITER $$

CREATE PROCEDURE shema_add_voice_organisation_scope(IN p_table VARCHAR(64))
BEGIN
  DECLARE v_exists INT DEFAULT 0;
  DECLARE v_table_exists INT DEFAULT 0;
  DECLARE v_index_name VARCHAR(128);
  DECLARE v_constraint_name VARCHAR(128);

  SELECT COUNT(*) INTO v_table_exists
    FROM information_schema.tables
   WHERE table_schema = DATABASE() AND table_name = p_table;

  IF v_table_exists > 0 THEN
    SELECT COUNT(*) INTO v_exists
      FROM information_schema.columns
     WHERE table_schema = DATABASE()
       AND table_name = p_table
       AND column_name = 'organisation_id';
    IF v_exists = 0 THEN
      SET @sql = CONCAT('ALTER TABLE `', p_table, '` ADD COLUMN `organisation_id` CHAR(36) NULL');
      PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
    END IF;

    SET v_index_name = CONCAT('idx_', p_table, '_organisation');
    SELECT COUNT(*) INTO v_exists
      FROM information_schema.statistics
     WHERE table_schema = DATABASE()
       AND table_name = p_table
       AND index_name = v_index_name;
    IF v_exists = 0 THEN
      SET @sql = CONCAT('ALTER TABLE `', p_table, '` ADD INDEX `', v_index_name, '` (`organisation_id`)');
      PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
    END IF;

    SET v_constraint_name = CONCAT('fk_', p_table, '_organisation');
    SELECT COUNT(*) INTO v_exists
      FROM information_schema.table_constraints
     WHERE table_schema = DATABASE()
       AND table_name = p_table
       AND constraint_name = v_constraint_name
       AND constraint_type = 'FOREIGN KEY';
    IF v_exists = 0 THEN
      SET @sql = CONCAT('ALTER TABLE `', p_table, '` ADD CONSTRAINT `', v_constraint_name, '` FOREIGN KEY (`organisation_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE');
      PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
    END IF;
  END IF;
END$$

DELIMITER ;

CALL shema_add_voice_organisation_scope('voice_songs');
CALL shema_add_voice_organisation_scope('voice_song_collections');
CALL shema_add_voice_organisation_scope('voice_song_imports');
CALL shema_add_voice_organisation_scope('voice_media_folders');
CALL shema_add_voice_organisation_scope('voice_media_assets');
CALL shema_add_voice_organisation_scope('voice_services');
CALL shema_add_voice_organisation_scope('voice_service_templates');

DROP PROCEDURE shema_add_voice_organisation_scope;

INSERT INTO schema_migrations (version, description)
VALUES ('2026-12-07-organisation-voice-ownership', 'Add organisation ownership to Shema Voice resources')
ON DUPLICATE KEY UPDATE description = VALUES(description);
