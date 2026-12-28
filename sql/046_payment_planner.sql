-- Payment planner: how often a scheduled expense repeats, from when, and
-- whether the app charges it alone or waits to be marked as paid. Existing rows
-- stay monthly and automatic. Additive and safe to run again.
SET @has_planner = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'fixed_monthly_expenses' AND COLUMN_NAME = 'charge_mode'
);
SET @sql_planner = IF(@has_planner = 0,
  'ALTER TABLE fixed_monthly_expenses ADD COLUMN frequency VARCHAR(20) NOT NULL DEFAULT ''monthly'', ADD COLUMN start_date DATE NULL, ADD COLUMN end_date DATE NULL, ADD COLUMN charge_mode VARCHAR(10) NOT NULL DEFAULT ''auto''',
  'SELECT 1');
PREPARE stmt_planner FROM @sql_planner;
EXECUTE stmt_planner;
DEALLOCATE PREPARE stmt_planner;

-- The day an expense was switched to manual: nothing before that month is owed.
SET @has_manual_since = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'fixed_monthly_expenses' AND COLUMN_NAME = 'manual_since'
);
SET @sql_manual_since = IF(@has_manual_since = 0,
  'ALTER TABLE fixed_monthly_expenses ADD COLUMN manual_since DATE NULL',
  'SELECT 1');
PREPARE stmt_manual_since FROM @sql_manual_since;
EXECUTE stmt_manual_since;
DEALLOCATE PREPARE stmt_manual_since;
