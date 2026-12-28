import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FixedMonthlyExpense } from '../../../domain/entities/fixed-monthly-expense.entity';
import { MysqlFixedExpenseChargeRepository } from '../../../infrastructure/database/mysql/repositories/mysql-fixed-expense-charge.repository';
import { AtomicChargeDueFixedExpensesUseCase } from './charge-due-fixed-expenses-atomic.use-case';

// Stand-in for the pool: charges and wallet only change on commit.
function fakeDatabase() {
  const state = { wallet: 2000, charges: [] as { expenseId: string; date: string; amount: number }[] };
  let failWallet = false;
  const pool = {
    getConnection: async () => {
      let staged: Array<() => void> = [];
      return {
        beginTransaction: async () => {
          staged = [];
        },
        query: async (sql: string, params: any[]) => {
          if (sql.startsWith('SELECT id FROM fixed_monthly_expenses')) return [[{ id: params[0] }]];
          if (sql.startsWith('SELECT 1 FROM fixed_expense_charges')) {
            return [state.charges.filter((c) => c.expenseId === params[0] && c.date.slice(0, 7) === params[1].slice(0, 7))];
          }
          if (sql.startsWith('INSERT INTO fixed_expense_charges')) {
            const [, expenseId, date, amount] = params;
            staged.push(() => state.charges.push({ expenseId, date, amount }));
          } else if (sql.startsWith('INSERT INTO user_finance_settings')) {
            if (failWallet) throw new Error('boom');
            staged.push(() => {
              state.wallet += params[1];
            });
          }
          return [{}];
        },
        commit: async () => staged.forEach((apply) => apply()),
        rollback: async () => {
          staged = [];
        },
        release: () => {},
      };
    },
  } as any;
  return { pool, state, failWallet: (value: boolean) => (failWallet = value) };
}

function setup(dayOfMonth: number | null = 5) {
  const db = fakeDatabase();
  const rent = FixedMonthlyExpense.fromPersistence({ id: 'rent', userId: 'u', name: 'Renta', amount: 500, dayOfMonth, description: null });
  const useCase = new AtomicChargeDueFixedExpensesUseCase(
    { findAllByUserId: async () => [rent] } as any,
    new MysqlFixedExpenseChargeRepository(db.pool),
    {} as any,
  );
  return { db, useCase, rent };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-04-10T18:00:00Z'));
});
afterEach(() => vi.useRealTimers());

describe('AtomicChargeDueFixedExpensesUseCase', () => {
  it('records the charge and lowers the wallet once', async () => {
    const { db, useCase } = setup();

    await useCase.execute('u');
    await useCase.execute('u');

    expect(db.state).toEqual({ wallet: 1500, charges: [{ expenseId: 'rent', date: '2026-04-05', amount: 500 }] });
  });

  it('leaves no charge behind when the wallet update fails, so it is retried', async () => {
    const { db, useCase } = setup();
    db.failWallet(true);

    await expect(useCase.execute('u')).rejects.toThrow('boom');
    expect(db.state).toEqual({ wallet: 2000, charges: [] });

    db.failWallet(false);
    await useCase.execute('u');
    expect(db.state.wallet).toBe(1500);
  });

  it.each([11, null])('does not charge before the due day or without one (%s)', async (day) => {
    const { db, useCase } = setup(day);

    await useCase.execute('u');

    expect(db.state).toEqual({ wallet: 2000, charges: [] });
  });

  it('does not charge the month again when the due day changes', async () => {
    const { db, useCase, rent } = setup();
    await useCase.execute('u');

    rent.applyUpdate({ dayOfMonth: 8 });
    await useCase.execute('u');

    expect(db.state.charges).toHaveLength(1);
    expect(db.state.wallet).toBe(1500);
  });
});
