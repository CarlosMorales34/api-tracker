import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FixedMonthlyExpense } from '../../../domain/entities/fixed-monthly-expense.entity';
import { MysqlFixedExpenseChargeRepository } from '../../../infrastructure/database/mysql/repositories/mysql-fixed-expense-charge.repository';
import { ChargeDueFixedExpensesUseCase } from './charge-due-fixed-expenses.use-case';
import { GetExpensesSummaryUseCase } from './get-expenses-summary.use-case';

interface Charge {
  expenseId: string;
  date: string;
  amount: number;
}

// In-memory fixed_expense_charges table, including its
// UNIQUE(fixed_expense_id, charge_date) constraint.
function makeChargeTable(charges: Charge[]) {
  return {
    query: async (sql: string, params: any[]) => {
      if (sql.startsWith('SELECT')) {
        const [expenseId, monthStart] = params;
        return [charges.filter((c) => c.expenseId === expenseId && c.date.slice(0, 7) === monthStart.slice(0, 7))];
      }
      const [, expenseId, date, amount] = params;
      if (charges.some((c) => c.expenseId === expenseId && c.date === date)) {
        throw Object.assign(new Error('Duplicate entry'), { code: 'ER_DUP_ENTRY' });
      }
      charges.push({ expenseId, date, amount });
      return [{ affectedRows: 1 }];
    },
  } as any;
}

function fixedExpense(dayOfMonth: number | null, amount = 500, id = 'rent') {
  return FixedMonthlyExpense.fromPersistence({
    id,
    userId: 'user-1',
    name: 'Renta',
    amount,
    dayOfMonth,
    description: null,
  });
}

function setup(expenses: FixedMonthlyExpense[], wallet = 2000) {
  const charges: Charge[] = [];
  const state = { wallet };
  const fixedRepository = {
    findAllByUserId: async () => expenses,
    sumByUserId: async () => expenses.reduce((sum, e) => sum + e.amount, 0),
  } as any;
  const settingsRepository = {
    adjustWalletBalance: async (_user: string, delta: number) => {
      state.wallet += delta;
    },
    find: async () => ({ debtTotal: 0, currency: 'MXN', week1AnchorDate: null, walletBalance: state.wallet }),
  } as any;
  const charge = new ChargeDueFixedExpensesUseCase(
    fixedRepository,
    new MysqlFixedExpenseChargeRepository(makeChargeTable(charges)),
    settingsRepository,
  );
  const summary = new GetExpensesSummaryUseCase(
    { sumByUserTypeAndMonth: async () => 0 } as any,
    { sumByUserAndMonth: async () => 0, sumByUserAndDateRange: async () => 0 } as any,
    fixedRepository,
    settingsRepository,
    charge,
  );
  return { charge, summary, charges, state };
}

function setToday(date: string) {
  vi.setSystemTime(new Date(`${date}T18:00:00Z`));
}

describe('charging fixed expenses', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('charges when the expenses summary is opened', async () => {
    setToday('2026-04-10');
    const { summary, charges, state } = setup([fixedExpense(5)]);

    const result = await summary.execute('user-1');

    expect(charges).toEqual([{ expenseId: 'rent', date: '2026-04-05', amount: 500 }]);
    expect(state.wallet).toBe(1500);
    // The balance used by the response is read after the charge.
    expect(result.sobrante).toBe(1000);
  });

  it('charges only once on a double open, even concurrently', async () => {
    setToday('2026-04-10');
    const { summary, charges, state } = setup([fixedExpense(5)]);

    await Promise.all([summary.execute('user-1'), summary.execute('user-1')]);
    await summary.execute('user-1');

    expect(charges).toHaveLength(1);
    expect(state.wallet).toBe(1500);
  });

  it.each([
    { label: '28-day month', today: '2026-02-28', chargeDate: '2026-02-28' },
    { label: '30-day month', today: '2026-04-30', chargeDate: '2026-04-30' },
    { label: '31-day month', today: '2026-03-31', chargeDate: '2026-03-31' },
  ])('charges a day-31 expense on the last day of a $label', async ({ today, chargeDate }) => {
    setToday(today);
    const { charge, charges } = setup([fixedExpense(31)]);

    await charge.execute('user-1');

    expect(charges.map((c) => c.date)).toEqual([chargeDate]);
  });

  it('does not charge before the due day, nor expenses without a day', async () => {
    setToday('2026-04-29');
    const { charge, charges, state } = setup([fixedExpense(31), fixedExpense(null, 100, 'gym')]);

    await charge.execute('user-1');

    expect(charges).toEqual([]);
    expect(state.wallet).toBe(2000);
  });

  it('never charges past months', async () => {
    setToday('2026-06-15');
    const { charge, charges } = setup([fixedExpense(1)]);

    await charge.execute('user-1');

    expect(charges.map((c) => c.date)).toEqual(['2026-06-01']);
  });

  it('does not charge a second time in the month when the due day changes', async () => {
    setToday('2026-04-10');
    const expense = fixedExpense(5);
    const { charge, charges, state } = setup([expense]);
    await charge.execute('user-1');

    expense.applyUpdate({ dayOfMonth: 8 });
    await charge.execute('user-1');

    expect(charges).toHaveLength(1);
    expect(state.wallet).toBe(1500);
  });
});
