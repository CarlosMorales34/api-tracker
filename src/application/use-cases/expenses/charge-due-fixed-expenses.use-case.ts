import { FinanceSettingsRepository } from '../../../domain/repositories/finance-settings.repository';
import { FixedExpenseChargeRepository } from '../../../domain/repositories/fixed-expense-charge.repository';
import { FixedMonthlyExpenseRepository } from '../../../domain/repositories/fixed-monthly-expense.repository';
import { autoDates, settlesByMonth } from '../../../shared/utils/scheduled-expense';
import { todayDateOnly } from '../../../shared/utils/week';

// Cobra la ocurrencia de ESTE mes calendario de cada gasto programado cuyo
// día ya pasó, exactamente una vez (fixed_expense_charges), descontando la
// cartera. Lo disparan Finanzas y Gastos. Los meses pasados que nunca se
// cobraron no se cobran solos.
export class ChargeDueFixedExpensesUseCase {
  constructor(
    private readonly fixedMonthlyExpenseRepository: FixedMonthlyExpenseRepository,
    private readonly fixedExpenseChargeRepository: FixedExpenseChargeRepository,
    private readonly financeSettingsRepository: FinanceSettingsRepository,
  ) {}

  async execute(userId: string): Promise<void> {
    const today = todayDateOnly();

    const fixedExpenses = await this.fixedMonthlyExpenseRepository.findAllByUserId(userId);
    for (const expense of fixedExpenses) {
      const schedule = expense.schedule();
      for (const chargeDate of autoDates(schedule, today)) {
        const isNewCharge = await this.fixedExpenseChargeRepository.createIfNotExists(
          expense.id,
          chargeDate,
          expense.amount,
          settlesByMonth(schedule.frequency),
        );
        if (isNewCharge) {
          await this.financeSettingsRepository.adjustWalletBalance(userId, -expense.amount);
        }
      }
    }
  }
}
