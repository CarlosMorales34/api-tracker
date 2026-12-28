import { DailyExpenseRepository } from '../../../domain/repositories/daily-expense.repository';
import { FinanceDebtPaymentRepository } from '../../../domain/repositories/finance-debt-payment.repository';
import { FixedExpenseChargeLedger } from '../../../domain/repositories/fixed-expense-charge.repository';
import { MoneyEntryRepository } from '../../../domain/repositories/money-entry.repository';
import { monthlyOccurrenceDate, round2 } from '../../../shared/utils/finance-calculations';
import { todayDateOnly } from '../../../shared/utils/week';

export interface MonthlyTrend {
  months: { month: string; income: number; expense: number }[];
}

// The current month uses the Finanzas/Inicio formula, so both screens agree.
interface CurrentMonthFlow {
  currentMonthFlow(userId: string): Promise<{ income: number; expense: number }>;
}

const DEFAULT_MONTHS = 6;

export class GetMonthlyTrendUseCase {
  constructor(
    private readonly moneyEntryRepository: MoneyEntryRepository,
    private readonly dailyExpenseRepository: DailyExpenseRepository,
    private readonly chargeLedger: Pick<FixedExpenseChargeLedger, 'sumByUserAndDateRange'>,
    private readonly debtPaymentRepository: FinanceDebtPaymentRepository,
    private readonly currentMonth: CurrentMonthFlow,
  ) {}

  async execute(userId: string, months = DEFAULT_MONTHS): Promise<MonthlyTrend> {
    const [year, month] = todayDateOnly().split('-').map(Number) as [number, number];

    const flows = Array.from({ length: months }, (_, index) => {
      const offset = months - 1 - index;
      const date = new Date(Date.UTC(year, month - 1 - offset, 1));
      const label = date.toISOString().slice(0, 7);
      return offset === 0
        ? this.current(userId, label)
        : this.past(userId, label, date.getUTCFullYear(), date.getUTCMonth() + 1);
    });

    return { months: await Promise.all(flows) };
  }

  private async current(userId: string, label: string) {
    const { income, expense } = await this.currentMonth.currentMonthFlow(userId);
    return { month: label, income: round2(income), expense: round2(expense) };
  }

  // A past month only counts what happened in it: today's fixed total is not
  // applied backwards, only the fixed expenses that were charged.
  private async past(userId: string, label: string, year: number, month: number) {
    const from = `${label}-01`;
    // Day 31 clamps to the last day of the month.
    const to = monthlyOccurrenceDate(year, month, 31);
    const [income, daily, charges, interest] = await Promise.all([
      this.moneyEntryRepository.sumByUserTypeAndMonth(userId, 'income', year, month),
      this.dailyExpenseRepository.sumByUserAndMonth(userId, year, month),
      this.chargeLedger.sumByUserAndDateRange(userId, from, to),
      this.debtPaymentRepository.sumInterestByUserAndDateRange(userId, from, to),
    ]);

    return { month: label, income: round2(income), expense: round2(daily + charges + interest) };
  }
}
