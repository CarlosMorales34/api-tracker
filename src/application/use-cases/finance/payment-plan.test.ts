import { describe, expect, it } from 'vitest';
import { FixedMonthlyExpense, FixedMonthlyExpenseProps } from '../../../domain/entities/fixed-monthly-expense.entity';
import { MysqlFixedExpenseChargeRepository } from '../../../infrastructure/database/mysql/repositories/mysql-fixed-expense-charge.repository';
import { GetPaymentPlanUseCase } from './get-payment-plan.use-case';
import { RecordScheduledPaymentUseCase } from './record-scheduled-payment.use-case';

const TODAY = '2026-12-10';

const expense = (over: Partial<FixedMonthlyExpenseProps> = {}) =>
  FixedMonthlyExpense.fromPersistence({
    id: 'rent',
    userId: 'u',
    name: 'Renta',
    amount: 500,
    dayOfMonth: 20,
    description: null,
    frequency: 'monthly',
    startDate: '2026-12-01',
    endDate: null,
    chargeMode: 'manual',
    ...over,
  });

interface Charge { id: string; expenseId: string; date: string; amount: number }

// Stand-in for the pool: the charges and the wallet, changed only on commit.
function fakeDatabase(expenseIds: string[]) {
  const state = { wallet: 2000, charges: [] as Charge[] };
  let next = 0;
  const matches = (sql: string, charge: Charge, id: string, date: string) =>
    charge.expenseId === id && (sql.includes('DATE_ADD') ? charge.date.slice(0, 7) === date.slice(0, 7) : charge.date === date);
  const pool = {
    getConnection: async () => {
      let staged: Array<() => void> = [];
      return {
        beginTransaction: async () => { staged = []; },
        commit: async () => staged.forEach((apply) => apply()),
        rollback: async () => { staged = []; },
        release: () => {},
        query: async (sql: string, params: any[]) => {
          if (sql.startsWith('SELECT id FROM fixed_monthly_expenses')) {
            return [expenseIds.includes(params[0]) ? [{ id: params[0] }] : []];
          }
          if (sql.startsWith('SELECT')) return [state.charges.filter((c) => matches(sql, c, params[0], params[1]))];
          if (sql.startsWith('INSERT INTO fixed_expense_charges')) {
            const [, expenseId, date, amount] = params;
            staged.push(() => state.charges.push({ id: `c${(next += 1)}`, expenseId, date, amount }));
          } else if (sql.startsWith('DELETE')) {
            staged.push(() => { state.charges = state.charges.filter((c) => c.id !== params[0]); });
          } else if (sql.startsWith('UPDATE fixed_expense_charges')) {
            staged.push(() => { state.charges.find((c) => c.id === params[1])!.amount = params[0]; });
          } else {
            staged.push(() => { state.wallet = Math.round((state.wallet + params[1]) * 100) / 100; });
          }
          return [{}];
        },
      };
    },
  } as any;
  return { pool, state };
}

function payments(current: FixedMonthlyExpense) {
  const db = fakeDatabase([current.id]);
  const useCase = new RecordScheduledPaymentUseCase(
    { findById: async (id: string) => (id === current.id ? current : null) } as any,
    new MysqlFixedExpenseChargeRepository(db.pool),
  );
  return { db, useCase };
}

describe('marking a scheduled payment', () => {
  const due = { expenseId: 'rent', date: '2026-12-20' };

  it('takes it from the wallet once', async () => {
    const { db, useCase } = payments(expense());
    await useCase.pay('u', due);

    await expect(useCase.pay('u', due)).rejects.toThrow('ya está registrado');
    expect(db.state.wallet).toBe(1500);
    expect(db.state.charges.map((c) => [c.date, c.amount])).toEqual([['2026-12-20', 500]]);
  });

  it('corrects the real amount and gives the money back when unmarked', async () => {
    const { db, useCase } = payments(expense());
    await useCase.pay('u', { ...due, amount: 480.55 });
    expect(db.state.wallet).toBe(1519.45);

    await useCase.correct('u', { ...due, amount: 520 });
    expect(db.state.wallet).toBe(1480);

    await useCase.undo('u', due, TODAY);
    expect(db.state).toEqual({ wallet: 2000, charges: [] });
  });

  it('skips without touching the wallet', async () => {
    const { db, useCase } = payments(expense());
    await useCase.pay('u', { ...due, skip: true });

    expect(db.state.wallet).toBe(2000);
    await expect(useCase.correct('u', { ...due, amount: 10 })).rejects.toThrow();
    expect(db.state.charges[0]!.amount).toBe(0);
  });

  it('settles two weeks of a weekly payment separately', async () => {
    const { db, useCase } = payments(expense({ frequency: 'weekly', dayOfMonth: null }));
    await useCase.pay('u', { expenseId: 'rent', date: '2026-12-08' });
    await useCase.pay('u', { expenseId: 'rent', date: '2026-12-15' });

    expect(db.state.wallet).toBe(1000);
  });

  it('does not correct an automatic charge', async () => {
    const { db, useCase } = payments(expense({ chargeMode: 'auto', dayOfMonth: 5 }));
    await useCase.pay('u', { expenseId: 'rent', date: '2026-12-05' });

    await expect(useCase.correct('u', { expenseId: 'rent', date: '2026-12-05', amount: 10 })).rejects.toThrow('automático');
    expect(db.state.wallet).toBe(1500);
  });

  it('refuses another user, a date without payment and unmarking a charge the app would repeat', async () => {
    const manual = payments(expense());
    await expect(manual.useCase.pay('other', due)).rejects.toThrow('not found');
    await expect(manual.useCase.pay('u', { ...due, date: '2026-12-21' })).rejects.toThrow('no tiene un pago');

    const automatic = payments(expense({ chargeMode: 'auto', dayOfMonth: 5 }));
    await automatic.useCase.pay('u', { expenseId: 'rent', date: '2026-12-05' });
    await expect(automatic.useCase.undo('u', { expenseId: 'rent', date: '2026-12-05' }, TODAY)).rejects.toThrow('automático');
    expect(automatic.db.state.wallet).toBe(1500);
  });
});

const payDay = (name: string, amount: number) => ({
  name,
  amount,
  currency: 'MXN',
  recurrence: 'semimonthly' as const,
  weekStartDate: '2026-11-28',
  confirmedDate: '2026-11-30',
  createdAt: 1,
});

function plan(expenses: FixedMonthlyExpense[], options: { income?: boolean; charges?: any[]; cards?: any[]; installments?: any[]; today?: string } = {}) {
  return new GetPaymentPlanUseCase(
    {
      isAvailable: async () => true,
      findIncomeRecords: async () => (options.income === false ? [] : [payDay('Sueldo', 8000)]),
      findConfirmedOccurrences: async () => [],
      findDismissals: async () => [],
    } as any,
    { find: async () => ({ walletBalance: 2000, currency: 'MXN' }) } as any,
    { supportsSchedules: async () => true, findAllByUserId: async () => expenses } as any,
    { findByUser: async () => options.charges ?? [] },
    { findAllByUserId: async () => options.cards ?? [] } as any,
    { execute: async () => {} } as any,
    { findAllByUserId: async () => options.installments ?? [] } as any,
  ).execute('u', options.today ?? TODAY);
}

describe('payment plan', () => {
  it('shows the current period and six pay days, each with its own payments', async () => {
    const { periods } = await plan([expense()]);

    expect(periods.map((p) => [p.kind, p.from])).toEqual([
      ['current', '2026-11-30'],
      ['paycheck', '2026-12-15'],
      ['paycheck', '2026-12-31'],
      ['paycheck', '2027-01-15'],
      ['paycheck', '2027-01-31'],
      ['paycheck', '2027-02-15'],
      ['paycheck', '2027-02-28'],
    ]);
    // Rent is due on the 20th: with the paycheck of the 15th, once a month.
    expect(periods[1]).toMatchObject({ income: 8000, total: 500, pending: 500, left: 7500 });
    expect(periods[2]).toMatchObject({ total: 0, left: 8000 });
    expect(periods.flatMap((p) => p.items.map((i) => i.date))).toEqual(['2026-12-20', '2027-01-20', '2027-02-20']);
  });

  it('keeps overdue manual payments in the current period and marks the paid ones', async () => {
    const water = expense({ id: 'water', name: 'Agua', amount: 100, dayOfMonth: 2, startDate: '2026-11-02' });
    const gym = expense({ id: 'gym', name: 'Gym', amount: 300, dayOfMonth: 5, chargeMode: 'auto', startDate: null });
    const { periods } = await plan([water, gym], {
      charges: [
        { fixedExpenseId: 'gym', chargeDate: '2026-12-05', amount: 300 },
        { fixedExpenseId: 'water', chargeDate: '2026-12-02', amount: 90 },
      ],
    });

    expect(periods[0]!.items.map((i) => [i.name, i.date, i.status, i.amount])).toEqual([
      ['Agua', '2026-11-02', 'overdue', 100],
      ['Agua', '2026-12-02', 'paid', 90],
      ['Gym', '2026-12-05', 'paid', 300],
    ]);
    expect(periods[0]).toMatchObject({ income: null, left: null, total: 490, pending: 100 });
  });

  it('keeps a late payment listed after marking it, so it can be unmarked', async () => {
    const water = expense({ id: 'water', name: 'Agua', amount: 100, dayOfMonth: 2, startDate: '2026-11-02' });
    const { periods } = await plan([water], {
      charges: [{ fixedExpenseId: 'water', chargeDate: '2026-11-02', amount: 100, settledOn: '2026-12-09' }],
    });

    expect(periods[0]!.items.map((i) => [i.date, i.status])).toEqual([['2026-11-02', 'paid'], ['2026-12-02', 'overdue']]);
  });

  // Paid every 15th and end of month: on the 20th the current one began on the 15th.
  it('starts the current period on the last pay day: what was paid before is not listed', async () => {
    const water = expense({ id: 'water', name: 'Agua', amount: 100, dayOfMonth: 2, startDate: '2026-11-02' });
    const gym = expense({ id: 'gym', name: 'Gym', amount: 300, dayOfMonth: 5, chargeMode: 'auto', startDate: null });
    const net = expense({ id: 'net', name: 'Internet', amount: 400, dayOfMonth: 16, chargeMode: 'auto', startDate: null });
    const { periods } = await plan([water, gym, net], {
      today: '2026-12-20',
      charges: [
        { fixedExpenseId: 'water', chargeDate: '2026-12-02', amount: 100, settledOn: '2026-12-02' },
        { fixedExpenseId: 'gym', chargeDate: '2026-12-05', amount: 300 },
        { fixedExpenseId: 'net', chargeDate: '2026-12-16', amount: 400 },
      ],
    });

    expect(periods[0]).toMatchObject({ kind: 'current', from: '2026-12-15', to: '2026-12-30', total: 500, pending: 100 });
    // The one still unpaid stays, however old it is.
    expect(periods[0]!.items.map((i) => [i.name, i.date, i.status])).toEqual([
      ['Agua', '2026-11-02', 'overdue'],
      ['Internet', '2026-12-16', 'paid'],
    ]);
  });

  it('keeps one marked during this period although it was due before', async () => {
    const water = expense({ id: 'water', name: 'Agua', amount: 100, dayOfMonth: 2 });
    const { periods } = await plan([water], {
      today: '2026-12-20',
      charges: [{ fixedExpenseId: 'water', chargeDate: '2026-12-02', amount: 100, settledOn: '2026-12-18' }],
    });

    expect(periods[0]!.items.map((i) => [i.date, i.status])).toEqual([['2026-12-02', 'paid']]);
  });

  it('does not make months before the switch to manual overdue', async () => {
    const rent = expense({ dayOfMonth: 5, startDate: '2026-06-05', manualSince: '2026-12-01' });
    const { periods } = await plan([rent]);

    expect(periods[0]!.items.map((i) => i.date)).toEqual(['2026-12-05']);
  });

  it('puts installments in their periods and the card balance in the current one', async () => {
    const card = { id: 'card', name: 'Visa', dueDay: 18, amountOwed: 1600 };
    const laptop = { cardId: 'card', totalAmount: 1200, months: 4, paidCount: 1, firstDueDate: '2026-11-18' };
    const { periods } = await plan([], { cards: [card], installments: [laptop] });

    // 900 left in installments of 300, so 700 of the balance is regular.
    expect(periods.map((p) => p.total)).toEqual([700, 300, 0, 300, 0, 300, 0]);
  });

  it('without a recurring income shows months and no made-up money', async () => {
    const { periods, missing } = await plan([expense()], { income: false });

    expect(periods.map((p) => [p.kind, p.from, p.to]).slice(0, 2)).toEqual([
      ['current', '2026-12-01', '2026-12-31'],
      ['month', '2027-01-01', '2027-01-31'],
    ]);
    expect(periods.every((p) => p.income === null && p.left === null)).toBe(true);
    expect(missing[0]).toContain('días de cobro');
  });
});
