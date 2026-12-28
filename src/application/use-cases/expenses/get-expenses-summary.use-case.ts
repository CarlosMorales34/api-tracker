import { DEFAULT_FINANCE_SETTINGS } from '../../../domain/entities/finance-settings.entity';
import { MoneyEntryRepository } from '../../../domain/repositories/money-entry.repository';
import { DailyExpenseRepository } from '../../../domain/repositories/daily-expense.repository';
import { FixedMonthlyExpenseRepository } from '../../../domain/repositories/fixed-monthly-expense.repository';
import { FinanceSettingsRepository } from '../../../domain/repositories/finance-settings.repository';
import { ChargeDueFixedExpensesUseCase } from './charge-due-fixed-expenses.use-case';
import { FixedExpenseChargeRepository } from '../../../domain/repositories/fixed-expense-charge.repository';
import { monthTotal } from '../../../shared/utils/scheduled-expense';
import { formatDateOnly, getWeekRange, parseDateOnly, todayDateOnly } from '../../../shared/utils/week';

export interface ExpensesSummary {
  monthIncome: number;
  monthDailyTotal: number;
  fixedTotal: number;
  monthExpenseTotal: number;
  sobrante: number;
  weekTotal: number;
  currency: string;
}

export class GetExpensesSummaryUseCase {
  constructor(
    private readonly moneyEntryRepository: MoneyEntryRepository,
    private readonly dailyExpenseRepository: DailyExpenseRepository,
    private readonly fixedMonthlyExpenseRepository: FixedMonthlyExpenseRepository,
    private readonly financeSettingsRepository: FinanceSettingsRepository,
    private readonly chargeDueFixedExpenses: ChargeDueFixedExpensesUseCase,
    private readonly charges?: Pick<FixedExpenseChargeRepository, 'findByUser'>,
  ) {}

  async execute(userId: string, date?: string): Promise<ExpensesSummary> {
    const targetDate = date ?? todayDateOnly();
    const parsed = parseDateOnly(targetDate);
    const year = parsed.getUTCFullYear();
    const month = parsed.getUTCMonth() + 1;
    const { start, end } = getWeekRange(parsed);

    // Antes de leer la cartera: abrir Gastos también cobra lo que ya venció.
    await this.chargeDueFixedExpenses.execute(userId);

    const [monthIncome, monthDailyTotal, fixedExpenses, weekTotal, settings, charges] = await Promise.all([
      this.moneyEntryRepository.sumByUserTypeAndMonth(userId, 'income', year, month),
      this.dailyExpenseRepository.sumByUserAndMonth(userId, year, month),
      this.fixedMonthlyExpenseRepository.findAllByUserId(userId),
      this.dailyExpenseRepository.sumByUserAndDateRange(userId, formatDateOnly(start), formatDateOnly(end)),
      this.financeSettingsRepository.find(userId),
      this.charges?.findByUser(userId) ?? [],
    ]);

    const fixedTotal = monthTotal(fixedExpenses.map((expense) => expense.schedule()), charges, year, month);
    const monthExpenseTotal = monthDailyTotal + fixedTotal;
    const resolvedSettings = settings ?? DEFAULT_FINANCE_SETTINGS;

    return {
      monthIncome,
      monthDailyTotal,
      fixedTotal,
      monthExpenseTotal,
      sobrante: resolvedSettings.walletBalance - monthExpenseTotal,
      weekTotal,
      currency: resolvedSettings.currency,
    };
  }
}
