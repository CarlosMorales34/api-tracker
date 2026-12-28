-- One weight per set, as a JSON array parallel to `reps`. Additive and safe to
-- run more than once. NULL means every set uses `weight`, so existing rows and
-- older clients keep working. When the sets differ, `weight` holds the heaviest.
-- Without this column the API keeps working and only refuses differing weights.
SET @has_set_weights = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'workout_exercises' AND COLUMN_NAME = 'set_weights'
);
SET @sql_set_weights = IF(@has_set_weights = 0,
  'ALTER TABLE workout_exercises ADD COLUMN set_weights JSON NULL DEFAULT NULL AFTER reps',
  'SELECT 1');
PREPARE stmt_set_weights FROM @sql_set_weights;
EXECUTE stmt_set_weights;
DEALLOCATE PREPARE stmt_set_weights;
