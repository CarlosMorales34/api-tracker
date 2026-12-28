-- Rollback of 043_card_installments.sql. Run only on request.
-- Card balances and the wallet stay as they are. Cut-off days, the list of
-- months-without-interest purchases and the dismissed incomes are lost (the
-- dismissed ones are expected again).

DROP TABLE IF EXISTS credit_card_installments;
DROP TABLE IF EXISTS finance_income_dismissals;

SET @has_cut_off_day = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'credit_cards' AND COLUMN_NAME = 'cut_off_day'
);
SET @sql_cut_off_day = IF(@has_cut_off_day = 1, 'ALTER TABLE credit_cards DROP COLUMN cut_off_day', 'SELECT 1');
PREPARE stmt_cut_off_day FROM @sql_cut_off_day;
EXECUTE stmt_cut_off_day;
DEALLOCATE PREPARE stmt_cut_off_day;
