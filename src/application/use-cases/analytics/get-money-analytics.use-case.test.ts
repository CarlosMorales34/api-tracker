import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FixedMonthlyExpense } from '../../../domain/entities/fixed-monthly-expense.entity';
import { ChargeDueFixedExpensesUseCase } from '../expenses/charge-due-fixed-expenses.use-case';
import { GetExpensesSummaryUseCase } from '../expenses/get-expenses-summary.use-case';
import { GetMoneyAnalyticsUseCase } from './get-money-analytics.use-case';

const expense = (id: string, amount: number, extra: Partial<Parameters<typeof FixedMonthlyExpense.fromPersistence>[0]> = {}) =>
  FixedMonthlyExpense.fromPersistence({ id, userId: 'u', name: id, amount, dayOfMonth: 5, description: null, ...extra });

// Rent every month, automatic and not yet charged in December; insurance once a year, in November.
const expenses = [
  expense('rent', 500),
  expense('insurance', 1200, { frequency: 'yearly', startDate: '2026-11-10', dayOfMonth: null }),
];
const daily: Record<number, number> = { 11: 100, 12: 300.5 };

interface Options {
  hasFinance?: boolean;
  income?: Record<number, number>;
  currencies?: Record<string, (string | null)[]>;
}

// Only reads exist: any write would throw.
function sources({ income = { 12: 2000 } }: Options) {
  return {
    money: { sumByUserTypeAndMonth: async (_u: string, _t: string, _y: number, month: number) => income[month] ?? 0 } as any,
    daily: { sumByUserAndMonth: async (_u: string, _y: number, month: number) => daily[month] ?? 0, sumByUserAndDateRange: async () => 0 } as any,
    fixed: { findAllByUserId: async () => expenses } as any,
    settings: { find: async () => ({ debtTotal: 0, currency: 'MXN', week1AnchorDate: null, walletBalance: 5000 }) } as any,
    charges: { findByUser: async () => [{ fixedExpenseId: 'rent', chargeDate: '2026-11-05', amount: 500 }] } as any,
  };
}

function moneyAnalytics(options: Options = {}) {
  const source = sources(options);
  const categories = {
    sumDailyExpensesByCategory: async (_u: string, from: string) => from === '2026-12-01'
      ? [{ categoryId: 'food', name: 'Comida', total: 250.5 }, { categoryId: null, name: null, total: 50 }]
      : [{ categoryId: 'food', name: 'Comida', total: 100 }],
  } as any;
  return new GetMoneyAnalyticsUseCase(
    source.money, source.daily, source.fixed, source.settings, source.charges, categories,
    { find: async () => ({ hasActivities: true, hasFinance: options.hasFinance ?? true, hasHealth: true }) },
    { findIncomeCurrencies: async (_u: string, from: string) => (options.currencies ?? { '2026-12-01': ['MXN'] })[from] ?? [] },
  );
}

describe('money of a month', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-28T18:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('totals the month and the previous one as the Gastos screen does, without charging anything', async () => {
    const result = await moneyAnalytics().execute('u', '2026-12-28');

    expect(result).toMatchObject({
      currency: 'MXN',
      month: { month: '2026-12', income: 2000, expense: 800.5, scheduledTotal: 500, hasIncome: true, mixedCurrency: false },
      previous: { month: '2026-11', income: 0, expense: 1800, scheduledTotal: 1700, hasIncome: false, mixedCurrency: false },
    });
    expect(result!.month.categories).toEqual([
      { categoryId: 'food', name: 'Comida', total: 250.5 },
      { categoryId: null, name: 'Sin categoría', total: 50 },
    ]);
    expect(result!.previous.categories).toEqual([{ categoryId: 'food', name: 'Comida', total: 100 }]);

    // The Gastos screen charges what is due before adding up.
    const source = sources({});
    const charged: string[] = [];
    const gastos = new GetExpensesSummaryUseCase(
      source.money, source.daily, source.fixed, source.settings,
      new ChargeDueFixedExpensesUseCase(
        source.fixed,
        { createIfNotExists: async (id: string, date: string) => Boolean(charged.push(`${id} ${date}`)) } as any,
        { adjustWalletBalance: async () => {} } as any,
      ),
      source.charges,
    );
    for (const [date, month] of [['2026-12-28', result!.month], ['2026-11-15', result!.previous]] as const) {
      const screen = await gastos.execute('u', date);
      expect([month.income, month.expense]).toEqual([screen.monthIncome, screen.monthExpenseTotal]);
    }
    expect(charged).toContain('rent 2026-12-05');
  });

  it('flags a month with income in another currency than the wallet', async () => {
    const result = await moneyAnalytics({ currencies: { '2026-12-01': ['MXN', 'USD'], '2026-11-01': [null] } }).execute('u', '2026-12-28');
    expect(result!.month).toMatchObject({ mixedCurrency: true, hasIncome: true });
    expect(result!.previous).toMatchObject({ mixedCurrency: false, hasIncome: true });
  });

  it('has nothing without the finance module', async () => {
    expect(await moneyAnalytics({ hasFinance: false }).execute('u', '2026-12-28')).toBeNull();
  });
});
