-- Card cut-off day, months-without-interest purchases and dismissed expected
-- income. Additive, portable (no ADD COLUMN IF NOT EXISTS) and safe to run again.

SET @has_cut_off_day = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'credit_cards' AND COLUMN_NAME = 'cut_off_day'
);
SET @sql_cut_off_day = IF(@has_cut_off_day = 0,
  'ALTER TABLE credit_cards ADD COLUMN cut_off_day TINYINT NULL AFTER due_day',
  'SELECT 1');
PREPARE stmt_cut_off_day FROM @sql_cut_off_day;
EXECUTE stmt_cut_off_day;
DEALLOCATE PREPARE stmt_cut_off_day;

-- What is left to pay of each purchase is part of credit_cards.amount_owed.
CREATE TABLE IF NOT EXISTS credit_card_installments (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  card_id CHAR(36) NOT NULL,
  name VARCHAR(150) NOT NULL,
  total_amount DECIMAL(12,2) NOT NULL,
  months SMALLINT NOT NULL,
  paid_count SMALLINT NOT NULL DEFAULT 0,
  purchase_date DATE NOT NULL,
  first_due_date DATE NOT NULL,
  added_to_balance TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_credit_card_installments_user
    FOREIGN KEY (user_id) REFERENCES users (id)
    ON DELETE CASCADE,
  CONSTRAINT fk_credit_card_installments_card
    FOREIGN KEY (card_id) REFERENCES credit_cards (id)
    ON DELETE CASCADE,
  INDEX idx_credit_card_installments_user_card (user_id, card_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 'occurrence' = that income did not arrive; 'series' = not expected any more.
CREATE TABLE IF NOT EXISTS finance_income_dismissals (
  user_id CHAR(36) NOT NULL,
  series_key VARCHAR(150) NOT NULL,
  occurrence_date DATE NOT NULL,
  scope ENUM('occurrence', 'series') NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, series_key, occurrence_date, scope),
  CONSTRAINT fk_finance_income_dismissals_user
    FOREIGN KEY (user_id) REFERENCES users (id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
