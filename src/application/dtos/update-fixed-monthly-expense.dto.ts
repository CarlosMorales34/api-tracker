import type { ChargeMode, ExpenseFrequency } from '../../shared/utils/scheduled-expense';

export interface UpdateFixedMonthlyExpenseDto {
  name?: string;
  amount?: number;
  dayOfMonth?: number | null;
  description?: string | null;
  frequency?: ExpenseFrequency;
  startDate?: string | null;
  endDate?: string | null;
  chargeMode?: ChargeMode;
}
