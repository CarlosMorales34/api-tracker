import { FinanceSettingsRepository } from '../../../domain/repositories/finance-settings.repository';
import { FixedExpenseChargeLedger } from '../../../domain/repositories/fixed-expense-charge.repository';
import { FixedMonthlyExpenseRepository } from '../../../domain/repositories/fixed-monthly-expense.repository';
import { autoDates, settlesByMonth } from '../../../shared/utils/scheduled-expense';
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

    for (const expense of await this.expenses.findAllByUserId(userId)) {
      const schedule = expense.schedule();
      for (const chargeDate of autoDates(schedule, today)) {
        await this.ledger.chargeAndDebit(userId, expense.id, chargeDate, expense.amount, settlesByMonth(schedule.frequency));
      }
    }
  }
}
