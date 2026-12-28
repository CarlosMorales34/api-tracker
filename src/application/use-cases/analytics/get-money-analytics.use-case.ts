import { DailyExpenseRepository } from '../../../domain/repositories/daily-expense.repository';
import { ExpenseCategoryRepository } from '../../../domain/repositories/expense-category.repository';
import { FinanceSettingsRepository } from '../../../domain/repositories/finance-settings.repository';
import { FixedExpenseChargeRepository } from '../../../domain/repositories/fixed-expense-charge.repository';
import { FixedMonthlyExpenseRepository } from '../../../domain/repositories/fixed-monthly-expense.repository';
import { MoneyEntryRepository } from '../../../domain/repositories/money-entry.repository';
import { PersonalAnalyticsRepository } from '../../../domain/repositories/personal-analytics.repository';
import { UserModuleSettingsRepository } from '../../../domain/repositories/user-module-settings.repository';
import { DEFAULT_USER_MODULE_SETTINGS } from '../../../domain/entities/user-module-settings.entity';
import { monthlyOccurrenceDate } from '../../../shared/utils/finance-calculations';
import { ChargeDueFixedExpensesUseCase } from '../expenses/charge-due-fixed-expenses.use-case';
import { GetExpensesSummaryUseCase } from '../expenses/get-expenses-summary.use-case';
import { GetSpendingByCategoryUseCase, SpendingByCategory } from '../expenses/get-spending-by-category.use-case';

export interface MoneyMonth {
  month: string;
  income: number;
  // "Gastos del mes" of the Gastos screen: daily plus scheduled expenses.
  expense: number;
  scheduledTotal: number;
  hasIncome: boolean;
  // Income in another currency than the wallet: it cannot be compared.
  mixedCurrency: boolean;
  // Daily expenses only; with scheduledTotal they add up to `expense`.
  categories: SpendingByCategory['categories'];
}

export interface MoneyAnalytics {
  currency: string;
  month: MoneyMonth;
  previous: MoneyMonth;
}

// Analytics never writes. Opening Gastos charges what is due first, which moves
// the wallet and adds rows; the month totals are the same without it, because a
// due date that is not charged yet already counts with its scheduled amount.
const NO_CHARGING = { execute: async () => {} } as unknown as ChargeDueFixedExpensesUseCase;

export class GetMoneyAnalyticsUseCase {
  private readonly expensesSummary: GetExpensesSummaryUseCase;
  private readonly spendingByCategory: GetSpendingByCategoryUseCase;

  constructor(
    moneyEntryRepository: MoneyEntryRepository,
    dailyExpenseRepository: DailyExpenseRepository,
    fixedMonthlyExpenseRepository: FixedMonthlyExpenseRepository,
    financeSettingsRepository: FinanceSettingsRepository,
    chargeRepository: Pick<FixedExpenseChargeRepository, 'findByUser'>,
    categoryRepository: ExpenseCategoryRepository,
    private readonly moduleSettingsRepository: Pick<UserModuleSettingsRepository, 'find'>,
    private readonly analyticsRepository: Pick<PersonalAnalyticsRepository, 'findIncomeCurrencies'>,
  ) {
    this.expensesSummary = new GetExpensesSummaryUseCase(
      moneyEntryRepository,
      dailyExpenseRepository,
      fixedMonthlyExpenseRepository,
      financeSettingsRepository,
      NO_CHARGING,
      chargeRepository,
    );
    this.spendingByCategory = new GetSpendingByCategoryUseCase(categoryRepository);
  }

  // The month of `date` and the one before it; null without the finance module.
  async execute(userId: string, date: string): Promise<MoneyAnalytics | null> {
    const modules = (await this.moduleSettingsRepository.find(userId)) ?? DEFAULT_USER_MODULE_SETTINGS;
    if (!modules.hasFinance) return null;

    const [year, month] = date.split('-').map(Number) as [number, number];
    const previousMonth = new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 7);
    const [current, previous] = await Promise.all([
      this.month(userId, date.slice(0, 7)),
      this.month(userId, previousMonth),
    ]);

    return { currency: current.currency, month: current.totals, previous: previous.totals };
  }

  private async month(userId: string, month: string): Promise<{ currency: string; totals: MoneyMonth }> {
    const [year, monthNumber] = month.split('-').map(Number) as [number, number];
    const from = `${month}-01`;
    const [summary, spending, currencies] = await Promise.all([
      this.expensesSummary.execute(userId, from),
      this.spendingByCategory.execute(userId, month),
      // Day 31 clamps to the last day of the month.
      this.analyticsRepository.findIncomeCurrencies(userId, from, monthlyOccurrenceDate(year, monthNumber, 31)),
    ]);

    return {
      currency: summary.currency,
      totals: {
        month,
        income: summary.monthIncome,
        expense: summary.monthExpenseTotal,
        scheduledTotal: summary.fixedTotal,
        hasIncome: currencies.length > 0,
        // As in the week summary, an entry without a currency is in the wallet's.
        mixedCurrency: currencies.some((currency) => currency !== null && currency !== summary.currency),
        categories: spending.categories,
      },
    };
  }
}
