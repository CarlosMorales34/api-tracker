import { describe, expect, it } from 'vitest';
import { FixedMonthlyExpense, FixedMonthlyExpenseProps } from '../../../domain/entities/fixed-monthly-expense.entity';
import { countedAmount, monthTotal, pendingBefore } from '../../../shared/utils/scheduled-expense';
import { todayDateOnly } from '../../../shared/utils/week';
import { CreateFixedExpenseUseCase } from './create-fixed-expense.use-case';
import { UpdateFixedExpenseUseCase } from './update-fixed-expense.use-case';

// An automatic expense saved before the planner.
const legacy = (over: Partial<FixedMonthlyExpenseProps> = {}) =>
  FixedMonthlyExpense.fromPersistence({
    id: 'rent',
    userId: 'u',
    name: 'Renta',
    amount: 3000,
    dayOfMonth: 5,
    description: null,
    ...over,
  });

const charge = (chargeDate: string, amount = 2800) => ({ fixedExpenseId: 'rent', chargeDate, amount });

function repository(current?: FixedMonthlyExpense) {
  const saved: FixedMonthlyExpense[] = [];
  return {
    saved,
    supportsSchedules: async () => true,
    findById: async () => current ?? null,
    save: async (expense: FixedMonthlyExpense) => { saved.push(expense); },
    update: async () => {},
  };
}

const update = (current: FixedMonthlyExpense, dto: object, charges = [charge('2026-10-05')]) =>
  new UpdateFixedExpenseUseCase(repository(current) as any, { findByUser: async () => charges }).execute('u', 'rent', dto);

describe('switching an automatic expense to manual', () => {
  const switched = (over: Partial<FixedMonthlyExpenseProps> = {}) => {
    const expense = legacy(over);
    expense.applyUpdate({ chargeMode: 'manual' }, '2026-11-20');
    return expense.schedule();
  };

  it('owes nothing before the month of the switch', () => {
    expect(pendingBefore(switched({ startDate: '2026-06-05' }), [], '2026-11-20', '2026-12-01')).toEqual(['2026-11-05']);
    expect(pendingBefore(switched(), [charge('2026-11-05')], '2026-11-20', '2026-12-01')).toEqual([]);
  });

  it('keeps the earlier months as they were', () => {
    const before = legacy().schedule();
    const charges = [charge('2026-10-05')];

    expect(monthTotal([switched()], charges, 2026, 10)).toBe(monthTotal([before], charges, 2026, 10));
    expect(monthTotal([switched()], charges, 2026, 3)).toBe(3000);
  });

  it('switching back leaves it as it was', () => {
    const expense = legacy();
    const original = expense.schedule();
    expense.applyUpdate({ chargeMode: 'manual' }, '2026-11-20');
    expense.applyUpdate({ chargeMode: 'auto' }, '2026-11-21');

    expect(expense.schedule()).toEqual(original);
  });
});

describe('what a charged date counts in totals', () => {
  it('uses the current amount of an automatic expense and the paid one of a manual one', () => {
    const manual = legacy({ chargeMode: 'manual', startDate: '2026-11-05' }).schedule();

    expect(countedAmount(legacy().schedule(), charge('2026-11-05'))).toBe(3000);
    expect(countedAmount(manual, charge('2026-11-05'))).toBe(2800);
    expect(countedAmount(legacy().schedule(), charge('2026-11-05', 0))).toBe(0);
  });
});

describe('editing the dates of a scheduled expense', () => {
  const weekly = () => legacy({ frequency: 'weekly', dayOfMonth: null, startDate: '2026-11-05', chargeMode: 'manual' });
  const paid = [charge('2026-11-05')];

  it('refuses to move dates that have payments', async () => {
    await expect(update(weekly(), { startDate: '2026-11-06' }, paid)).rejects.toThrow('ya tiene pagos');
    await expect(update(weekly(), { frequency: 'biweekly' }, paid)).rejects.toThrow('ya tiene pagos');
  });

  it('allows it without payments, and other changes with them', async () => {
    await expect(update(weekly(), { startDate: '2026-11-06' }, [])).resolves.toBeDefined();
    await expect(update(weekly(), { amount: 10, startDate: '2026-11-05' }, paid)).resolves.toBeDefined();
  });

  it('moves a first date that was the due day along with the day', async () => {
    const expense = legacy({ startDate: '2026-11-20', dayOfMonth: 20, chargeMode: 'manual' });

    expect((await update(expense, { dayOfMonth: 2 }, [])).startDate).toBe('2026-11-02');
  });
});

describe('creating a scheduled expense', () => {
  const create = (dto: object) =>
    new CreateFixedExpenseUseCase(repository() as any).execute('u', { name: 'x', amount: 1, ...dto } as any);

  it('counts a manual one given by day from today', async () => {
    const day = todayDateOnly().endsWith('-05') ? 6 : 5;
    const expense = await create({ dayOfMonth: day });

    expect([expense.startDate, expense.dayOfMonth]).toEqual([todayDateOnly(), day]);
  });

  it('ends after the number of payments asked', async () => {
    const monthly = await create({ frequency: 'monthly', startDate: '2026-12-31', occurrences: 3 });
    const weekly = await create({ frequency: 'weekly', startDate: '2026-12-29', occurrences: 2 });

    expect([monthly.endDate, weekly.endDate]).toEqual(['2027-02-28', '2027-01-05']);
    await expect(create({ frequency: 'once', startDate: '2026-12-29', occurrences: 2 })).rejects.toThrow('una sola vez');
  });
});
