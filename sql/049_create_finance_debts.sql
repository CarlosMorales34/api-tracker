-- Debt control: several named debts and their payments. Nothing here moves the
-- wallet. The single debt captured so far becomes "Deuda general", with its
-- payments; finance_debt_payments is left as it is for the past expense totals.
--
-- Run ONCE. A second run stops at the first statement because the table already
-- exists. Select the database before running it.

CREATE TABLE finance_debts (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  name VARCHAR(100) NOT NULL,
  amount DECIMAL(12,2) NOT NULL,
  annual_rate DECIMAL(5,2) NULL,
  monthly_payment DECIMAL(10,2) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_finance_debts_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  INDEX idx_finance_debts_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE finance_debt_records (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  debt_id CHAR(36) NOT NULL,
  paid_on DATE NOT NULL,
  amount DECIMAL(10,2) NOT NULL,
  interest_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_finance_debt_records_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_finance_debt_records_debt FOREIGN KEY (debt_id) REFERENCES finance_debts (id) ON DELETE CASCADE,
  INDEX idx_finance_debt_records_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The stored debt is what is still owed: its amount is that plus the capital
-- already paid, so the balance stays the same.
INSERT INTO finance_debts (id, user_id, name, amount)
SELECT UUID(), s.user_id, 'Deuda general', s.debt_total + COALESCE(p.principal, 0)
FROM user_finance_settings s
LEFT JOIN (
  SELECT user_id, SUM(amount - interest_amount) AS principal
  FROM finance_debt_payments
  GROUP BY user_id
) p ON p.user_id = s.user_id
WHERE s.debt_total > 0 OR p.user_id IS NOT NULL;

-- A payment was stored under its week: the day it was captured is used when it
-- falls inside that week.
INSERT INTO finance_debt_records (id, user_id, debt_id, paid_on, amount, interest_amount, created_at)
SELECT p.id, p.user_id, d.id,
  IF(DATE(p.created_at) BETWEEN p.week_start_date AND p.week_start_date + INTERVAL 6 DAY, DATE(p.created_at), p.week_start_date),
  p.amount, p.interest_amount, p.created_at
FROM finance_debt_payments p
JOIN finance_debts d ON d.user_id = p.user_id;
