-- Rollback of 041_workout_set_weights.sql. Run only on explicit request: it
-- deletes the per-set weights. Each exercise keeps its heaviest set in `weight`.
-- Restart the API afterwards: it remembers that the column exists.
SET @has_set_weights = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'workout_exercises' AND COLUMN_NAME = 'set_weights'
);
SET @sql_set_weights = IF(@has_set_weights = 1,
  'ALTER TABLE workout_exercises DROP COLUMN set_weights',
  'SELECT 1');
PREPARE stmt_set_weights FROM @sql_set_weights;
EXECUTE stmt_set_weights;
DEALLOCATE PREPARE stmt_set_weights;
