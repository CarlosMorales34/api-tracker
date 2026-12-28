import type { ChargeMode, ExpenseFrequency } from '../../shared/utils/scheduled-expense';

export interface CreateFixedMonthlyExpenseDto {
  name: string;
  amount: number;
  dayOfMonth?: number | null;
  description?: string | null;
  frequency?: ExpenseFrequency;
  startDate?: string | null;
  endDate?: string | null;
  chargeMode?: ChargeMode;
  // Ends after this many payments, instead of on a date.
  occurrences?: number;
}
