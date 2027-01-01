import { describe, expect, it, vi } from 'vitest';
import { FixedMonthlyExpense } from '../../../domain/entities/fixed-monthly-expense.entity';
import { GetFinanceWeekSummaryUseCase } from './get-finance-week-summary.use-case';
import { MoneyEntry } from '../../../domain/entities/money-entry.entity';
import { ChargeDueFixedExpensesUseCase } from '../expenses/charge-due-fixed-expenses.use-case';

function entry(amount: number, currency: string | null) {
  return MoneyEntry.fromPersistence({
    id: crypto.randomUUID(),
    userId: 'user-1',
    type: 'income',
    name: 'Sueldo',
    amount,
    recurrence: 'unique',
    weekStartDate: '2026-09-05',
    currency,
  });
}

function makeUseCase(
  income: MoneyEntry[],
  settingsOverrides: Partial<{ walletBalance: number; debtTotal: number; currency: string }> = {},
  data: Partial<{ debtPaid: number; fixed: { id: string; dayOfMonth: number; amount: number }[] }> = {},
) {
  const moneyEntryRepository = { findByUserAndWeek: vi.fn().mockResolvedValue(income) } as any;
  const financeSettingsRepository = {
    find: vi.fn().mockResolvedValue({
      debtTotal: settingsOverrides.debtTotal ?? 0,
      currency: settingsOverrides.currency ?? 'MXN',
      week1AnchorDate: null,
      walletBalance: settingsOverrides.walletBalance ?? 0,
    }),
    adjustWalletBalance: vi.fn(),
  } as any;
  const debtPaymentRepository = {
    sumByUser: vi.fn().mockResolvedValue(data.debtPaid ?? 0),
    sumByUserAndWeek: vi.fn().mockResolvedValue(0),
    sumInterestByUserAndWeek: vi.fn().mockResolvedValue(0),
  } as any;
  const savingsRepository = {
    sumByUser: vi.fn().mockResolvedValue(0),
    sumByUserAndWeek: vi.fn().mockResolvedValue(0),
  } as any;
  const dailyExpenseRepository = { sumByUserAndDateRange: vi.fn().mockResolvedValue(0) } as any;
  const fixed = (data.fixed ?? []).map((row) => FixedMonthlyExpense.fromPersistence({ id: row.id, userId: 'u', name: 'Renta', amount: row.amount, dayOfMonth: row.dayOfMonth, description: null }));
  const fixedMonthlyExpenseRepository = { findAllByUserId: vi.fn().mockResolvedValue(fixed) } as any;
  const fixedExpenseChargeRepository = { createIfNotExists: vi.fn() } as any;

  return new GetFinanceWeekSummaryUseCase(
    moneyEntryRepository,
    financeSettingsRepository,
    debtPaymentRepository,
    savingsRepository,
    dailyExpenseRepository,
    fixedMonthlyExpenseRepository,
    new ChargeDueFixedExpensesUseCase(fixedMonthlyExpenseRepository, fixedExpenseChargeRepository, financeSettingsRepository),
  );
}

describe('GetFinanceWeekSummaryUseCase', () => {
  it('currency = la moneda de los ingresos cuando todos comparten una', async () => {
    const useCase = makeUseCase([entry(1000, 'USD'), entry(500, 'USD')], { currency: 'MXN' });
    const summary = await useCase.execute('user-1', '2026-09-05');
    expect(summary.currency).toBe('USD');
    expect(summary.totalIncome).toBe(1500);
  });

  it("currency = 'mixed' cuando los ingresos de la semana no comparten una sola moneda", async () => {
    const useCase = makeUseCase([entry(1000, 'MXN'), entry(500, 'USD')]);
    const summary = await useCase.execute('user-1', '2026-09-05');
    expect(summary.currency).toBe('mixed');
  });

  it('filas viejas sin currency (NULL) usan la moneda actual del usuario para el chequeo de mezcla', async () => {
    const useCase = makeUseCase([entry(1000, null)], { currency: 'MXN' });
    const summary = await useCase.execute('user-1', '2026-09-05');
    expect(summary.currency).toBe('MXN');
  });

  it('netWorth is the liquidity: debt is only tracked and never subtracted', async () => {
    const useCase = makeUseCase([], { walletBalance: 10000, debtTotal: 3000 });
    const summary = await useCase.execute('user-1', '2026-09-05');
    expect(summary.netWorth).toBe(10000);
  });

  it('balance = totalIncome - totalExpense, expuesto explícitamente (antes el front lo calculaba solo)', async () => {
    const useCase = makeUseCase([entry(2000, 'MXN')]);
    const summary = await useCase.execute('user-1', '2026-09-05');
    expect(summary.balance).toBe(summary.totalIncome - summary.totalExpense);
  });

  it.each([
    { label: '28-day month', week: '2026-02-28' },
    { label: '30-day month', week: '2026-04-25' },
    { label: '31-day month', week: '2026-03-28' },
  ])('counts a day-31 fixed expense once in the end-of-month week of a $label', async ({ week }) => {
    // Future weeks relative to "today" are never charged, only totalled.
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-10T18:00:00Z'));
    try {
      const useCase = makeUseCase([], {}, { fixed: [{ id: 'rent', dayOfMonth: 31, amount: 700 }] });
      const summary = await useCase.execute('user-1', week);
      expect(summary.totalExpense).toBe(700);
    } finally {
      vi.useRealTimers();
    }
  });

  it('debtRemaining is the stored debt, which payments already reduced (never subtracted twice)', async () => {
    const useCase = makeUseCase([], { walletBalance: 5000, debtTotal: 9000 }, { debtPaid: 1000 });
    const summary = await useCase.execute('user-1', '2026-09-05');
    expect(summary.debtRemaining).toBe(9000);
    expect(summary.netWorth).toBe(5000);
  });

  it('debtRemaining is not negative when payments were made with no captured debt', async () => {
    const useCase = makeUseCase([], { walletBalance: 5000 }, { debtPaid: 1000 });
    const summary = await useCase.execute('user-1', '2026-09-05');
    expect(summary.debtRemaining).toBe(0);
    expect(summary.netWorth).toBe(5000);
  });
});
