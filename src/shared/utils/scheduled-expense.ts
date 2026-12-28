// When a scheduled expense falls due, and which of those dates are settled.
// Every reader of scheduled expenses goes through here.
import { monthlyOccurrenceDate, toCents } from './finance-calculations';
import { quincenaAfter } from './recurrence';
import { addDaysUTC, formatDateOnly, parseDateOnly } from './week';

export const EXPENSE_FREQUENCIES = [
  'once',
  'weekly',
  'biweekly',
  'semimonthly',
  'monthly',
  'every_2_months',
  'yearly',
] as const;
export type ExpenseFrequency = (typeof EXPENSE_FREQUENCIES)[number];
export type ChargeMode = 'auto' | 'manual';

export interface Schedule {
  id: string;
  amount: number;
  dayOfMonth: number | null;
  frequency: ExpenseFrequency;
  startDate: string | null;
  endDate: string | null;
  chargeMode: ChargeMode;
  // The day it was switched from automatic to manual.
  manualSince?: string | null;
}

// One settled date. An amount of 0 means the user skipped it.
export interface ScheduledCharge {
  fixedExpenseId: string;
  chargeDate: string;
  amount: number;
  // The day it was marked.
  settledOn?: string;
}

const MONTHS_APART: Partial<Record<ExpenseFrequency, number>> = { monthly: 1, every_2_months: 2, yearly: 12 };

// One per calendar month at most: a charge anywhere in the month settles it.
export const settlesByMonth = (frequency: ExpenseFrequency): boolean => frequency in MONTHS_APART;

const shift = (date: string, days: number) => formatDateOnly(addDaysUTC(parseDateOnly(date), days));

const monthIndex = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;

// Dates the expense falls due between `from` and `to`, both included.
export function occurrencesBetween(expense: Schedule, from: string, to: string): string[] {
  const { frequency, startDate } = expense;
  const first = startDate && startDate > from ? startDate : from;
  const last = expense.endDate && expense.endDate < to ? expense.endDate : to;
  if (first > last) return [];

  const every = MONTHS_APART[frequency];
  if (every) {
    const day = expense.dayOfMonth ?? (startDate ? Number(startDate.slice(8, 10)) : null);
    if (day === null) return [];
    const dates: string[] = [];
    for (let index = monthIndex(first); index <= monthIndex(last); index += 1) {
      if (every > 1 && startDate && (index - monthIndex(startDate)) % every !== 0) continue;
      const date = monthlyOccurrenceDate(Math.floor(index / 12), (index % 12) + 1, day);
      if (date >= first && date <= last) dates.push(date);
    }
    return dates;
  }

  if (!startDate) return [];
  if (frequency === 'once') return startDate >= first && startDate <= last ? [startDate] : [];

  const dates: string[] = [];
  if (frequency === 'semimonthly') {
    for (let date = quincenaAfter(shift(first, -1)); date <= last; date = quincenaAfter(date)) dates.push(date);
    return dates;
  }
  const step = frequency === 'weekly' ? 7 : 14;
  for (let date = startDate; date <= last; date = shift(date, step)) {
    if (date >= first) dates.push(date);
  }
  return dates;
}

// The charge that settles the occurrence of `date`, if any.
export function chargeFor<T extends ScheduledCharge>(expense: Schedule, date: string, charges: T[]): T | undefined {
  const length = settlesByMonth(expense.frequency) ? 7 : 10;
  return charges.find(
    (charge) => charge.fixedExpenseId === expense.id && charge.chargeDate.slice(0, length) === date.slice(0, length),
  );
}

const unsettled = (expense: Schedule, charges: ScheduledCharge[], from: string, to: string) =>
  occurrencesBetween(expense, from, to).filter((date) => !chargeFor(expense, date, charges));

// What gets charged without asking: this month's due dates of automatic
// expenses, settled or not. Months that passed uncharged are left alone.
export function autoDates(expense: Schedule, today: string): string[] {
  return expense.chargeMode === 'auto' ? occurrencesBetween(expense, `${today.slice(0, 7)}-01`, today) : [];
}

// From when a manual expense is owed: its first date, and never before the
// month it stopped being automatic. null = no limit known.
export function manualBoundary(expense: Schedule): string | null {
  const switched = expense.manualSince ? `${expense.manualSince.slice(0, 7)}-01` : null;
  if (!switched) return expense.startDate;
  return expense.startDate && expense.startDate > switched ? expense.startDate : switched;
}

// What a date amounts to in totals. A skipped one is nothing; only what was
// marked by hand replaces the scheduled amount with the paid one.
export function countedAmount(expense: Schedule, charge: ScheduledCharge | undefined): number {
  if (!charge) return expense.amount;
  if (charge.amount === 0) return 0;
  if (expense.chargeMode !== 'manual') return expense.amount;
  const since = manualBoundary(expense);
  return !since || charge.chargeDate >= `${since.slice(0, 7)}-01` ? charge.amount : expense.amount;
}

// The last date of an expense that ends after `count` payments.
export function nthOccurrence(expense: Schedule, count: number): string | null {
  if (!expense.startDate) return null;
  const until = `${Number(expense.startDate.slice(0, 4)) + count + 1}-12-31`;
  return occurrencesBetween({ ...expense, endDate: null }, expense.startDate, until)[count - 1] ?? null;
}

// Dates still to be paid before `until`. Manual ones include everything overdue.
export function pendingBefore(expense: Schedule, charges: ScheduledCharge[], today: string, until: string): string[] {
  const from = expense.chargeMode === 'manual' ? (manualBoundary(expense) ?? today) : today;
  return unsettled(expense, charges, from, shift(until, -1));
}

// What the scheduled expenses amount to in a month.
export function monthTotal(expenses: Schedule[], charges: ScheduledCharge[], year: number, month: number): number {
  const from = monthlyOccurrenceDate(year, month, 1);
  const to = monthlyOccurrenceDate(year, month, 31);
  let cents = 0;
  for (const expense of expenses) {
    // Charged dates the schedule no longer has still happened.
    const own = charges.filter((charge) => charge.fixedExpenseId === expense.id && charge.chargeDate >= from && charge.chargeDate <= to);
    const matched = new Set<ScheduledCharge>();
    const dates = occurrencesBetween(expense, from, to);
    // A monthly expense saved without a day has no date but still costs.
    const undated = expense.frequency === 'monthly' && expense.dayOfMonth === null && !expense.startDate;
    if (undated) cents += toCents(expense.amount);
    for (const date of dates) {
      const charge = chargeFor(expense, date, charges);
      if (charge) matched.add(charge);
      cents += toCents(countedAmount(expense, charge));
    }
    if (!undated) for (const charge of own) if (!matched.has(charge)) cents += toCents(charge.amount);
  }
  return cents / 100;
}
