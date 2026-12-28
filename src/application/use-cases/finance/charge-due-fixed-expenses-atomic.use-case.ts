import { FinanceSettingsRepository } from '../../../domain/repositories/finance-settings.repository';
import { FixedExpenseChargeLedger } from '../../../domain/repositories/fixed-expense-charge.repository';
import { FixedMonthlyExpenseRepository } from '../../../domain/repositories/fixed-monthly-expense.repository';
import { monthlyOccurrenceDate } from '../../../shared/utils/finance-calculations';
import { todayDateOnly } from '../../../shared/utils/week';
import { ChargeDueFixedExpensesUseCase } from '../expenses/charge-due-fixed-expenses.use-case';

// Same rule as the base class (this month's due occurrences, once), but the
// charge and the wallet move together: a failure leaves neither, so the next
// visit retries. It extends the base so every caller takes it unchanged.
export class AtomicChargeDueFixedExpensesUseCase extends ChargeDueFixedExpensesUseCase {
  constructor(
    private readonly expenses: FixedMonthlyExpenseRepository,
    private readonly ledger: FixedExpenseChargeLedger,
    financeSettingsRepository: FinanceSettingsRepository,
  ) {
    super(expenses, ledger, financeSettingsRepository);
  }

  override async execute(userId: string): Promise<void> {
    const today = todayDateOnly();
    const [year, month] = today.split('-').map(Number) as [number, number];

    for (const expense of await this.expenses.findAllByUserId(userId)) {
      if (expense.dayOfMonth === null) continue;
      const chargeDate = monthlyOccurrenceDate(year, month, expense.dayOfMonth);
      if (chargeDate > today) continue;
      await this.ledger.chargeAndDebit(userId, expense.id, chargeDate, expense.amount);
    }
  }
}
