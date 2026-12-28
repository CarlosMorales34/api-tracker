-- Removes the planner columns. Skipped dates stay as charges of 0. Manual
-- expenses lose their day first, so the old code never charges them by itself.
SET @has_planner = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'fixed_monthly_expenses' AND COLUMN_NAME = 'charge_mode'
);
SET @sql_days = IF(@has_planner = 1,
  'UPDATE fixed_monthly_expenses SET day_of_month = NULL WHERE charge_mode = ''manual''',
  'SELECT 1');
PREPARE stmt_days FROM @sql_days;
EXECUTE stmt_days;
DEALLOCATE PREPARE stmt_days;

SET @sql_planner = IF(@has_planner = 1,
  'ALTER TABLE fixed_monthly_expenses DROP COLUMN frequency, DROP COLUMN start_date, DROP COLUMN end_date, DROP COLUMN charge_mode',
  'SELECT 1');
PREPARE stmt_planner FROM @sql_planner;
EXECUTE stmt_planner;
DEALLOCATE PREPARE stmt_planner;

SET @has_manual_since = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'fixed_monthly_expenses' AND COLUMN_NAME = 'manual_since'
);
SET @sql_manual_since = IF(@has_manual_since = 1,
  'ALTER TABLE fixed_monthly_expenses DROP COLUMN manual_since',
  'SELECT 1');
PREPARE stmt_manual_since FROM @sql_manual_since;
EXECUTE stmt_manual_since;
DEALLOCATE PREPARE stmt_manual_since;
