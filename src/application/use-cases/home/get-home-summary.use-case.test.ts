import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FixedMonthlyExpense } from '../../../domain/entities/fixed-monthly-expense.entity';
import { GetSavingsSummaryUseCase } from '../finance/get-savings-summary.use-case';
import { GetHomeSummaryUseCase } from './get-home-summary.use-case';

interface Dated {
  date: string;
  amount: number;
}

interface Data {
  income?: Dated[];
  daily?: Dated[];
  fixed?: number[];
  interest?: Dated[];
}

const total = (rows: Dated[], predicate: (date: string) => boolean) =>
  rows.filter((row) => predicate(row.date)).reduce((sum, row) => sum + row.amount, 0);

const inMonth = (year: number, month: number) => (date: string) => date.startsWith(`${year}-${String(month).padStart(2, '0')}-`);
const inYear = (year: number) => (date: string) => date.startsWith(`${year}-`);

function makeUseCases({ income = [], daily = [], fixed = [], interest = [] }: Data) {
  const moneyEntryRepository = {
    // No screen creates 'expense' money entries, so that type is always empty.
    sumByUserTypeAndMonth: async (_user: string, type: string, year: number, month: number) =>
      type === 'income' ? total(income, inMonth(year, month)) : 0,
    sumByUserTypeAndYear: async (_user: string, type: string, year: number) =>
      type === 'income' ? total(income, inYear(year)) : 0,
    findDistinctYearsWithEntries: async () =>
      [...new Set(income.map((row) => Number(row.date.slice(0, 4))))].sort((a, b) => b - a),
  } as any;
  const dailyExpenseRepository = {
    sumByUserAndMonth: async (_user: string, year: number, month: number) => total(daily, inMonth(year, month)),
    sumByUserAndDateRange: async (_user: string, from: string, to: string) => total(daily, (d) => d >= from && d <= to),
  } as any;
  const fixedMonthlyExpenseRepository = {
    findAllByUserId: async () =>
      fixed.map((amount, index) =>
        FixedMonthlyExpense.fromPersistence({ id: `fixed-${index}`, userId: 'u', name: 'Renta', amount: amount, dayOfMonth: 1, description: null }),
      ),
  } as any;
  const debtPaymentRepository = {
    sumInterestByUserAndDateRange: async (_user: string, from: string, to: string) =>
      total(interest, (d) => d >= from && d <= to),
  } as any;

  const savings = new GetSavingsSummaryUseCase(
    moneyEntryRepository,
    dailyExpenseRepository,
    fixedMonthlyExpenseRepository,
    debtPaymentRepository,
  );
  const home = new GetHomeSummaryUseCase(
    { findLoggedDates: async () => [] } as any,
    { execute: async () => ({ percent: null, categoryHours: [] }) } as any,
    moneyEntryRepository,
    { findLatest: async () => null } as any,
    { findActive: async () => null } as any,
    savings,
    { findLoggedDates: async () => [] } as any,
  );
  return { home, savings };
}

function setToday(date: string) {
  // 18:00 UTC is the same calendar day in America/Mexico_City.
  vi.setSystemTime(new Date(`${date}T18:00:00Z`));
}

describe('GetHomeSummaryUseCase balance', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    { label: '28-day month', today: '2026-02-28', lastDay: '2026-02-28' },
    { label: '30-day month', today: '2026-04-30', lastDay: '2026-04-30' },
    { label: '31-day month', today: '2026-03-31', lastDay: '2026-03-31' },
  ])('subtracts daily expenses, fixed expenses and debt interest in a $label', async ({ today, lastDay }) => {
    setToday(today);
    const monthStart = `${today.slice(0, 7)}-01`;
    const { home, savings } = makeUseCases({
      income: [{ date: monthStart, amount: 10000 }],
      daily: [
        { date: monthStart, amount: 100.1 },
        { date: lastDay, amount: 200.2 },
      ],
      fixed: [1500, 500],
      interest: [{ date: lastDay, amount: 50 }],
    });

    const summary = await home.execute('user-1');
    const savingsSummary = await savings.execute('user-1', 2026);

    expect(summary.monthlyBalance).toEqual({ amount: 7649.7, income: 10000, expenses: 2350.3, hasData: true });
    expect(summary.monthlyBalance.amount).toBe(savingsSummary.thisMonth);
    expect(summary.annualBalance.amount).toBe(savingsSummary.accumulated);
    expect(summary.annualBalance.hasData).toBe(true);
  });

  it('shows the real negative balance when there is no income', async () => {
    setToday('2026-03-15');
    const { home, savings } = makeUseCases({ daily: [{ date: '2026-03-10', amount: 300 }], fixed: [200] });

    const summary = await home.execute('user-1');
    const savingsSummary = await savings.execute('user-1', 2026);

    expect(summary.monthlyBalance).toEqual({ amount: -500, income: 0, expenses: 500, hasData: true });
    expect(summary.annualBalance.hasData).toBe(true);
    expect(summary.annualBalance.amount).toBe(savingsSummary.accumulated);
  });

  it('equals the income when there are no expenses', async () => {
    setToday('2026-04-30');
    const { home } = makeUseCases({ income: [{ date: '2026-04-04', amount: 8000 }] });

    const summary = await home.execute('user-1');

    expect(summary.monthlyBalance).toEqual({ amount: 8000, income: 8000, expenses: 0, hasData: true });
    expect(summary.annualBalance.amount).toBe(8000);
  });

  it('reports no data when there is nothing captured', async () => {
    setToday('2026-04-30');
    const { home } = makeUseCases({});

    const summary = await home.execute('user-1');

    expect(summary.monthlyBalance.hasData).toBe(false);
    expect(summary.annualBalance).toEqual({
      year: 2026,
      amount: 0,
      growthPercentVsPreviousYear: null,
      byYear: [],
      hasData: false,
    });
  });

  it('compares previous years with the same savings formula', async () => {
    setToday('2026-02-28');
    const { home, savings } = makeUseCases({
      income: [
        { date: '2026-02-07', amount: 5000 },
        { date: '2025-06-07', amount: 30000 },
      ],
      daily: [{ date: '2025-07-01', amount: 1000 }],
      fixed: [100],
    });

    const summary = await home.execute('user-1');
    const previous = await savings.execute('user-1', 2025);

    expect(summary.annualBalance.byYear).toEqual([{ year: 2025, amount: previous.accumulated }]);
    expect(summary.annualBalance.amount).toBe(4800);
  });
});

// Days back from `today`, as YYYY-MM-DD.
const daysBefore = (today: string, ...offsets: number[]) =>
  offsets.map((offset) => new Date(Date.parse(`${today}T00:00:00Z`) - offset * 86400000).toISOString().slice(0, 10));

function makeStreakHome(logged: { activity?: string[]; routine?: string[] }) {
  const repository = (dates: string[]) =>
    ({ findLoggedDates: async (_user: string, upTo: string) => dates.filter((date) => date <= upTo) }) as any;
  return new GetHomeSummaryUseCase(
    repository(logged.activity ?? []),
    { execute: async () => ({ percent: null, categoryHours: [] }) } as any,
    { findDistinctYearsWithEntries: async () => [] } as any,
    { findLatest: async () => null } as any,
    { findActive: async () => null } as any,
    { currentMonthFlow: async () => ({ income: 0, expense: 0 }), yearFlow: async () => ({ income: 0, expense: 0 }) } as any,
    repository(logged.routine ?? []),
  );
}

describe('GetHomeSummaryUseCase streak', () => {
  const today = '2026-12-28';

  beforeEach(() => {
    vi.useFakeTimers();
    setToday(today);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const streak = async (logged: { activity?: string[]; routine?: string[] }, userToday?: string) =>
    (await makeStreakHome(logged).execute('user-1', userToday)).streak;

  it('counts days with an activity log or a routine time log', async () => {
    const result = await streak({ activity: daysBefore(today, 0, 2), routine: daysBefore(today, 1, 2) });

    expect(result).toEqual({ days: 3, hasData: true });
  });

  it('keeps the streak while nothing is logged yet today', async () => {
    expect(await streak({ activity: daysBefore(today, 1, 2) })).toEqual({ days: 2, hasData: true });
  });

  it('is broken by an empty past day, and restored once that day is added', async () => {
    expect((await streak({ activity: daysBefore(today, 0, 2, 3) })).days).toBe(1);
    expect((await streak({ activity: daysBefore(today, 0, 2, 3), routine: daysBefore(today, 1) })).days).toBe(4);
  });

  it('is zero when yesterday and today are both empty', async () => {
    expect(await streak({ activity: daysBefore(today, 2, 3) })).toEqual({ days: 0, hasData: false });
  });

  it('never cuts a long streak short', async () => {
    const offsets = Array.from({ length: 500 }, (_, index) => index);

    expect((await streak({ activity: daysBefore(today, ...offsets) })).days).toBe(500);
  });

  it("counts from the user's local date when their device is ahead", async () => {
    const logged = { activity: daysBefore(today, -1, 0) };

    expect((await streak(logged)).days).toBe(1);
    expect((await streak(logged, '2026-12-29')).days).toBe(2);
  });
});
