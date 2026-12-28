import { describe, expect, it } from 'vitest';
import { autoDates, chargeFor, monthTotal, occurrencesBetween, pendingBefore, Schedule } from './scheduled-expense';

const expense = (over: Partial<Schedule> = {}): Schedule => ({
  id: 'e',
  amount: 100,
  dayOfMonth: null,
  frequency: 'monthly',
  startDate: null,
  endDate: null,
  chargeMode: 'manual',
  ...over,
});
const dates = (over: Partial<Schedule>, from = '2026-12-01', to = '2027-01-31') => occurrencesBetween(expense(over), from, to);
const charge = (chargeDate: string, amount = 100, fixedExpenseId = 'e') => ({ fixedExpenseId, chargeDate, amount });

describe('scheduled expense calendar', () => {
  it('repeats at each frequency from the first date', () => {
    expect(dates({ frequency: 'once', startDate: '2026-12-10' })).toEqual(['2026-12-10']);
    expect(dates({ frequency: 'weekly', startDate: '2026-12-22' }, '2026-12-01', '2027-01-06')).toEqual(['2026-12-22', '2026-12-29', '2027-01-05']);
    expect(dates({ frequency: 'biweekly', startDate: '2026-12-04' })).toEqual(['2026-12-04', '2026-12-18', '2027-01-01', '2027-01-15', '2027-01-29']);
    expect(dates({ frequency: 'semimonthly', startDate: '2026-12-20' })).toEqual(['2026-12-31', '2027-01-15', '2027-01-31']);
    expect(dates({ frequency: 'monthly', startDate: '2026-12-31', dayOfMonth: 31 }, '2026-12-01', '2027-02-28')).toEqual(['2026-12-31', '2027-01-31', '2027-02-28']);
    expect(dates({ frequency: 'every_2_months', startDate: '2026-11-05' }, '2026-12-01', '2027-04-01')).toEqual(['2027-01-05', '2027-03-05']);
    expect(dates({ frequency: 'yearly', startDate: '2025-12-15' })).toEqual(['2026-12-15']);
  });

  it('keeps an expense saved before the planner: every month on its day', () => {
    expect(dates({ dayOfMonth: 5, chargeMode: 'auto' })).toEqual(['2026-12-05', '2027-01-05']);
    expect(dates({ dayOfMonth: null })).toEqual([]);
  });

  it('stops at the end date and never starts before the first one', () => {
    expect(dates({ dayOfMonth: 5, startDate: '2027-01-05' })).toEqual(['2027-01-05']);
    expect(dates({ dayOfMonth: 5, startDate: '2026-12-05', endDate: '2026-12-31' })).toEqual(['2026-12-05']);
  });

  it('a monthly charge settles its month even if the day changed; a weekly one only its date', () => {
    expect(chargeFor(expense({ dayOfMonth: 20 }), '2026-12-20', [charge('2026-12-05')])).toBeDefined();
    const weekly = expense({ frequency: 'weekly', startDate: '2026-12-01' });
    expect(chargeFor(weekly, '2026-12-15', [charge('2026-12-08')])).toBeUndefined();
    expect(chargeFor(weekly, '2026-12-08', [charge('2026-12-08')])).toBeDefined();
    expect(chargeFor(weekly, '2026-12-08', [charge('2026-12-08', 100, 'other')])).toBeUndefined();
  });

  it('charges alone only automatic ones, due this month', () => {
    const weekly = expense({ frequency: 'weekly', startDate: '2026-11-03', chargeMode: 'auto' });
    expect(autoDates(weekly, '2026-12-15')).toEqual(['2026-12-01', '2026-12-08', '2026-12-15']);
    expect(autoDates({ ...weekly, chargeMode: 'manual' }, '2026-12-15')).toEqual([]);
  });

  it('keeps unpaid manual dates pending, the overdue ones too', () => {
    const rent = expense({ dayOfMonth: 1, startDate: '2026-10-01' });
    expect(pendingBefore(rent, [charge('2026-11-01')], '2026-12-15', '2027-01-15')).toEqual(['2026-10-01', '2026-12-01', '2027-01-01']);
    // An automatic one past its day was charged already: only what comes.
    expect(pendingBefore({ ...rent, chargeMode: 'auto' }, [], '2026-12-15', '2027-01-15')).toEqual(['2027-01-01']);
  });

  it('adds up a month with the real amounts and without the skipped ones', () => {
    const weekly = expense({ frequency: 'weekly', startDate: '2026-12-01' });
    // Five Tuesdays: one paid with another amount, one skipped.
    expect(monthTotal([weekly], [charge('2026-12-01', 80), charge('2026-12-08', 0)], 2026, 12)).toBe(380);
    // A charge on a date the schedule no longer has still happened.
    expect(monthTotal([expense({ dayOfMonth: 1, startDate: '2027-01-01' })], [charge('2026-12-01', 70)], 2026, 12)).toBe(70);
    // As before the planner: a monthly expense without a day still counts.
    expect(monthTotal([expense()], [], 2026, 12)).toBe(100);
    expect(monthTotal([expense({ frequency: 'yearly', startDate: '2026-03-01' })], [], 2026, 12)).toBe(0);
  });
});
