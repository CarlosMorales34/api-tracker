import { DEFAULT_FINANCE_SETTINGS } from '../../../domain/entities/finance-settings.entity';
import { MoneyEntry } from '../../../domain/entities/money-entry.entity';
import { MoneyEntryRepository } from '../../../domain/repositories/money-entry.repository';
import { FinanceSettingsRepository } from '../../../domain/repositories/finance-settings.repository';
import { FinanceDebtPaymentRepository } from '../../../domain/repositories/finance-debt-payment.repository';
import { FinanceSavingsRepository } from '../../../domain/repositories/finance-savings.repository';
import { DailyExpenseRepository } from '../../../domain/repositories/daily-expense.repository';
import { FixedMonthlyExpenseRepository } from '../../../domain/repositories/fixed-monthly-expense.repository';
import { ChargeDueFixedExpensesUseCase } from '../expenses/charge-due-fixed-expenses.use-case';
import { round2, weeklyBalance } from '../../../shared/utils/finance-calculations';
import { addDaysUTC, formatDateOnly, parseDateOnly } from '../../../shared/utils/week';
import { chargeFor, countedAmount, occurrencesBetween } from '../../../shared/utils/scheduled-expense';
import { FixedExpenseChargeRepository } from '../../../domain/repositories/fixed-expense-charge.repository';

type MoneyEntryJSON = ReturnType<MoneyEntry['toJSON']>;

export interface FinanceWeekSummary {
  weekStartDate: string;
  income: MoneyEntryJSON[];
  totalIncome: number;
  // Fuente: Gastos diarios (daily_expenses + fixed_monthly_expenses), no
  // finance_entries -- Finanzas ya no captura gastos, evita duplicar el dato.
  // Incluye el interés de abonos a deuda de esta semana (interestThisWeek).
  totalExpense: number;
  interestThisWeek: number;
  balance: number;
  debtTotal: number;
  debtPaid: number;
  debtRemaining: number;
  weekAbono: number;
  savingsAccumulated: number;
  weekSavings: number;
  // Moneda de esta semana -- 'mixed' si sus ingresos no comparten una sola
  // moneda (ver moneda por movimiento en money-entry.entity.ts). En ese
  // caso totalIncome/balance no deben mostrarse como una cifra confiable.
  currency: string;
  week1AnchorDate: string | null;
  walletBalance: number;
  netWorth: number;
}

export class GetFinanceWeekSummaryUseCase {
  constructor(
    private readonly moneyEntryRepository: MoneyEntryRepository,
    private readonly financeSettingsRepository: FinanceSettingsRepository,
    private readonly debtPaymentRepository: FinanceDebtPaymentRepository,
    private readonly savingsRepository: FinanceSavingsRepository,
    private readonly dailyExpenseRepository: DailyExpenseRepository,
    private readonly fixedMonthlyExpenseRepository: FixedMonthlyExpenseRepository,
    private readonly chargeDueFixedExpenses: ChargeDueFixedExpensesUseCase,
    private readonly charges?: Pick<FixedExpenseChargeRepository, 'findByUser'>,
  ) {}

  async execute(userId: string, weekStartDate: string): Promise<FinanceWeekSummary> {
    const entries = await this.moneyEntryRepository.findByUserAndWeek(userId, weekStartDate);
    const income = entries.filter((entry) => entry.type === 'income');
    const totalIncome = sum(income.map((entry) => entry.amount));

    const weekEnd = formatDateOnly(addDaysUTC(parseDateOnly(weekStartDate), 6));
    const [debtPaid, weekAbono, interestThisWeek, savingsAccumulated, weekSavings, dailyExpenseTotal, fixedExpenseTotal] =
      await Promise.all([
        this.debtPaymentRepository.sumByUser(userId),
        this.debtPaymentRepository.sumByUserAndWeek(userId, weekStartDate),
        this.debtPaymentRepository.sumInterestByUserAndWeek(userId, weekStartDate),
        this.savingsRepository.sumByUser(userId),
        this.savingsRepository.sumByUserAndWeek(userId, weekStartDate),
        this.dailyExpenseRepository.sumByUserAndDateRange(userId, weekStartDate, weekEnd),
        this.sumFixedExpensesInWeek(userId, weekStartDate),
        // Sin importar qué semana se esté viendo -- ver
        // ChargeDueFixedExpensesUseCase.
        this.chargeDueFixedExpenses.execute(userId),
      ]);
    const totalExpense = sum([dailyExpenseTotal, fixedExpenseTotal, interestThisWeek]);

    // Se lee después de chargeDueFixedExpenses a propósito: esa llamada
    // puede haber ajustado wallet_balance -- el balance devuelto debe
    // reflejar eso, no una copia de antes del cargo.
    const settings = (await this.financeSettingsRepository.find(userId)) ?? DEFAULT_FINANCE_SETTINGS;

    const currencies = new Set(income.map((entry) => entry.currency ?? settings.currency));
    const weekCurrency = currencies.size > 1 ? 'mixed' : ([...currencies][0] ?? settings.currency);

    return {
      weekStartDate,
      income: income.map((entry) => entry.toJSON()),
      totalIncome,
      totalExpense,
      interestThisWeek,
      balance: weeklyBalance({ income: totalIncome, expense: totalExpense }),
      debtTotal: settings.debtTotal,
      debtPaid,
      // debtTotal/debtPaid/debtRemaining/weekAbono describe the single debt from
      // before debt control (see DebtsUseCase); kept for older clients.
      debtRemaining: round2(settings.debtTotal),
      weekAbono,
      savingsAccumulated,
      weekSavings,
      currency: weekCurrency,
      week1AnchorDate: settings.week1AnchorDate,
      walletBalance: settings.walletBalance,
      // Debt is only tracked (see DebtsUseCase): it is not subtracted.
      netWorth: round2(settings.walletBalance),
    };
  }

  // Total de gastos programados que caen en la semana mostrada (incluye
  // días futuros dentro de esa semana) -- puramente informativo, no cobra.
  private async sumFixedExpensesInWeek(userId: string, weekStartDate: string): Promise<number> {
    const weekEnd = formatDateOnly(addDaysUTC(parseDateOnly(weekStartDate), 6));
    const [fixedExpenses, charges] = await Promise.all([
      this.fixedMonthlyExpenseRepository.findAllByUserId(userId),
      this.charges?.findByUser(userId) ?? [],
    ]);
    return sum(
      fixedExpenses.flatMap((expense) => {
        const schedule = expense.schedule();
        return occurrencesBetween(schedule, weekStartDate, weekEnd).map(
          (date) => countedAmount(schedule, chargeFor(schedule, date, charges)),
        );
      }),
    );
  }
}

function sum(values: number[]): number {
  return Math.round(values.reduce((total, value) => total + value, 0) * 100) / 100;
}
