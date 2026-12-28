SET @has_superset = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'workout_routine_exercises' AND COLUMN_NAME = 'superset_with_next'
);
SET @sql_superset = IF(@has_superset = 1,
  'ALTER TABLE workout_routine_exercises DROP COLUMN superset_with_next',
  'SELECT 1');
PREPARE stmt_superset FROM @sql_superset;
EXECUTE stmt_superset;
DEALLOCATE PREPARE stmt_superset;
