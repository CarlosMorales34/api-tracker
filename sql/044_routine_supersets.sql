-- Superset: an exercise joined with the next one of its routine, so the rest
-- starts after both. Additive and safe to run again. Without the column the API
-- keeps working and supersets are not saved.
SET @has_superset = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'workout_routine_exercises' AND COLUMN_NAME = 'superset_with_next'
);
SET @sql_superset = IF(@has_superset = 0,
  'ALTER TABLE workout_routine_exercises ADD COLUMN superset_with_next TINYINT(1) NOT NULL DEFAULT 0',
  'SELECT 1');
PREPARE stmt_superset FROM @sql_superset;
EXECUTE stmt_superset;
DEALLOCATE PREPARE stmt_superset;
