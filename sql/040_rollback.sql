-- Rollback of 040_finance_expected_income.sql. Run only on request.
-- Confirmed income entries and the wallet stay; the record of which
-- occurrences were confirmed is lost. 'semimonthly' entries become 'biweekly'
-- (every 14 days), the closest value the previous column accepts.

DROP TABLE IF EXISTS finance_income_confirmations;

UPDATE finance_entries SET recurrence = 'biweekly' WHERE recurrence = 'semimonthly';

ALTER TABLE finance_entries
  MODIFY COLUMN recurrence ENUM('unique', 'weekly', 'biweekly', 'monthly', 'yearly') NOT NULL DEFAULT 'unique';
