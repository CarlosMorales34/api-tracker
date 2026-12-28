-- Rollback of 042_expense_categories.sql. Run only on explicit request: it
-- deletes every category. Expenses, amounts and the wallet are not touched.
SET @has_category_fk = (
  SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'daily_expenses' AND CONSTRAINT_NAME = 'fk_daily_expenses_category'
);
SET @sql_category_fk = IF(@has_category_fk = 1,
  'ALTER TABLE daily_expenses DROP FOREIGN KEY fk_daily_expenses_category',
  'SELECT 1');
PREPARE stmt_category_fk FROM @sql_category_fk;
EXECUTE stmt_category_fk;
DEALLOCATE PREPARE stmt_category_fk;

SET @has_category_id = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'daily_expenses' AND COLUMN_NAME = 'category_id'
);
SET @sql_category_id = IF(@has_category_id = 1,
  'ALTER TABLE daily_expenses DROP COLUMN category_id',
  'SELECT 1');
PREPARE stmt_category_id FROM @sql_category_id;
EXECUTE stmt_category_id;
DEALLOCATE PREPARE stmt_category_id;

DROP TABLE IF EXISTS expense_categories;
