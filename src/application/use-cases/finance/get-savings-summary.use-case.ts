import { DailyExpenseRepository } from '../../../domain/repositories/daily-expense.repository';
import { FinanceDebtPaymentRepository } from '../../../domain/repositories/finance-debt-payment.repository';
import { FixedExpenseChargeLedger } from '../../../domain/repositories/fixed-expense-charge.repository';
import { FixedMonthlyExpenseRepository } from '../../../domain/repositories/fixed-monthly-expense.repository';
import { MoneyEntryRepository } from '../../../domain/repositories/money-entry.repository';
import { accumulatedSavings, round2 } from '../../../shared/utils/finance-calculations';
import { todayDateOnly } from '../../../shared/utils/week';

export interface SavingsSummary {
  year: number;
  // Ahorro neto del año hasta hoy = ingresos - gastos reales (calculado, ya
  // no un log manual -- ver finance_savings_log, que queda sin usarse desde
  // acá). Incluye el interés de abonos a deuda como gasto (el capital
  // abonado NO es gasto, ya baja deuda directamente). Puede ser negativo si
  // el usuario gastó más de lo que ingresó.
  accumulated: number;
  thisMonth: number;
}

// Gastos fijos: no se guarda "desde cuándo" existe cada uno. El año en curso
// usa el total ACTUAL por cada mes transcurrido (aproximación); un año pasado
// sólo resta lo que de verdad se cobró entonces (fixed_expense_charges).
export interface CashFlow {
  income: number;
  // Gastos diarios + programados + interés de abonos a deuda.
  expense: number;
}

export class GetSavingsSummaryUseCase {
  constructor(
    private readonly moneyEntryRepository: MoneyEntryRepository,
    private readonly dailyExpenseRepository: DailyExpenseRepository,
    private readonly fixedMonthlyExpenseRepository: FixedMonthlyExpenseRepository,
    private readonly debtPaymentRepository: FinanceDebtPaymentRepository,
    private readonly fixedExpenseChargeLedger?: Pick<FixedExpenseChargeLedger, 'sumByUserAndDateRange'>,
  ) {}

  async execute(userId: string, year: number): Promise<SavingsSummary> {
    const isCurrentYear = year === Number(todayDateOnly().slice(0, 4));
    const [yearly, monthly] = await Promise.all([
      this.yearFlow(userId, year),
      isCurrentYear ? this.currentMonthFlow(userId) : null,
    ]);

    return {
      year,
      accumulated: accumulatedSavings([yearly]),
      thisMonth: monthly ? accumulatedSavings([monthly]) : 0,
    };
  }

  // Ingresos y gastos reales del año (hasta hoy si es el actual). También los
  // usa el balance de Inicio, para que no exista una segunda fórmula.
  async yearFlow(userId: string, year: number): Promise<CashFlow> {
    const today = todayDateOnly();
    const [todayYear, todayMonth] = today.split('-').map(Number) as [number, number];
    const isCurrentYear = year === todayYear;
    const monthsElapsed = isCurrentYear ? todayMonth : 12;
    const yearEnd = isCurrentYear ? today : `${year}-12-31`;

    const [income, dailyExpense, fixedTotal, interest] = await Promise.all([
      this.moneyEntryRepository.sumByUserTypeAndYear(userId, 'income', year),
      this.dailyExpenseRepository.sumByUserAndDateRange(userId, `${year}-01-01`, yearEnd),
      year < todayYear
        ? (this.fixedExpenseChargeLedger?.sumByUserAndDateRange(userId, `${year}-01-01`, yearEnd) ?? 0)
        : this.fixedMonthlyExpenseRepository.sumByUserId(userId).then((total) => total * monthsElapsed),
      this.debtPaymentRepository.sumInterestByUserAndDateRange(userId, `${year}-01-01`, yearEnd),
    ]);

    return { income, expense: round2(dailyExpense + fixedTotal + interest) };
  }

  async currentMonthFlow(userId: string): Promise<CashFlow> {
    const today = todayDateOnly();
    const [year, month] = today.split('-').map(Number) as [number, number];

    const [income, dailyExpense, fixedMonthlyTotal, interest] = await Promise.all([
      this.moneyEntryRepository.sumByUserTypeAndMonth(userId, 'income', year, month),
      this.dailyExpenseRepository.sumByUserAndMonth(userId, year, month),
      this.fixedMonthlyExpenseRepository.sumByUserId(userId),
      this.debtPaymentRepository.sumInterestByUserAndDateRange(userId, `${today.slice(0, 7)}-01`, today),
    ]);

    return { income, expense: round2(dailyExpense + fixedMonthlyTotal + interest) };
  }
}
