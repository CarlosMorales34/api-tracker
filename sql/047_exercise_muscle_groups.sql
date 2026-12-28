-- Muscle group of a catalog exercise, to count the weekly sets of each one.
-- Empty until it is chosen in the catalog. Additive and safe to run again.
-- Without the column the API keeps working and exercises are not classified.
SET @has_muscle_group = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'exercise_catalog' AND COLUMN_NAME = 'muscle_group'
);
SET @sql_muscle_group = IF(@has_muscle_group = 0,
  'ALTER TABLE exercise_catalog ADD COLUMN muscle_group VARCHAR(20) NULL',
  'SELECT 1');
PREPARE stmt_muscle_group FROM @sql_muscle_group;
EXECUTE stmt_muscle_group;
DEALLOCATE PREPARE stmt_muscle_group;
