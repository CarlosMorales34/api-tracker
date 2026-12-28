-- Finance: quincena recurrence and confirmation of expected income.
-- Additive, portable (no ADD COLUMN IF NOT EXISTS) and safe to run again.

-- 'semimonthly' = day 15 and last day of the month. 'biweekly' keeps meaning
-- every 14 days: no existing row changes.
SET @has_semimonthly = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'finance_entries' AND COLUMN_NAME = 'recurrence'
    AND COLUMN_TYPE LIKE '%semimonthly%'
);
SET @sql_recurrence = IF(@has_semimonthly = 0,
  'ALTER TABLE finance_entries MODIFY COLUMN recurrence ENUM(''unique'', ''weekly'', ''biweekly'', ''monthly'', ''yearly'', ''semimonthly'') NOT NULL DEFAULT ''unique''',
  'SELECT 1');
PREPARE stmt_recurrence FROM @sql_recurrence;
EXECUTE stmt_recurrence;
DEALLOCATE PREPARE stmt_recurrence;

-- One row per confirmed occurrence of an expected income. The UNIQUE key is
-- what makes it count only once; deleting the income entry removes the row, so
-- the occurrence is pending again.
CREATE TABLE IF NOT EXISTS finance_income_confirmations (
  user_id CHAR(36) NOT NULL,
  series_key VARCHAR(150) NOT NULL,
  occurrence_date DATE NOT NULL,
  entry_id CHAR(36) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, series_key, occurrence_date),
  UNIQUE KEY uq_finance_income_confirmations_entry (entry_id),
  CONSTRAINT fk_finance_income_confirmations_user
    FOREIGN KEY (user_id) REFERENCES users (id)
    ON DELETE CASCADE,
  CONSTRAINT fk_finance_income_confirmations_entry
    FOREIGN KEY (entry_id) REFERENCES finance_entries (id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
