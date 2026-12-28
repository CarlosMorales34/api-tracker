-- Optional per-user category for daily expenses. Additive, portable (no
-- ADD COLUMN IF NOT EXISTS) and safe to run again. Without it the API keeps
-- working and categories are reported as unavailable.
CREATE TABLE IF NOT EXISTS expense_categories (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  name VARCHAR(60) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_expense_categories_user_name (user_id, name),
  CONSTRAINT fk_expense_categories_user
    FOREIGN KEY (user_id) REFERENCES users (id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- NULL = "Sin categoría": every existing expense stays as it is.
SET @has_category_id = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'daily_expenses' AND COLUMN_NAME = 'category_id'
);
SET @sql_category_id = IF(@has_category_id = 0,
  'ALTER TABLE daily_expenses ADD COLUMN category_id CHAR(36) NULL',
  'SELECT 1');
PREPARE stmt_category_id FROM @sql_category_id;
EXECUTE stmt_category_id;
DEALLOCATE PREPARE stmt_category_id;

-- Deleting a category leaves its expenses uncategorized.
SET @has_category_fk = (
  SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'daily_expenses' AND CONSTRAINT_NAME = 'fk_daily_expenses_category'
);
SET @sql_category_fk = IF(@has_category_fk = 0,
  'ALTER TABLE daily_expenses ADD CONSTRAINT fk_daily_expenses_category FOREIGN KEY (category_id) REFERENCES expense_categories (id) ON DELETE SET NULL',
  'SELECT 1');
PREPARE stmt_category_fk FROM @sql_category_fk;
EXECUTE stmt_category_fk;
DEALLOCATE PREPARE stmt_category_fk;
