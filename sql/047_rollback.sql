-- Removes the muscle group of the catalog exercises. The classification is lost.
SET @has_muscle_group = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'exercise_catalog' AND COLUMN_NAME = 'muscle_group'
);
SET @sql_muscle_group = IF(@has_muscle_group = 1,
  'ALTER TABLE exercise_catalog DROP COLUMN muscle_group',
  'SELECT 1');
PREPARE stmt_muscle_group FROM @sql_muscle_group;
EXECUTE stmt_muscle_group;
DEALLOCATE PREPARE stmt_muscle_group;
