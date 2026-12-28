import { addDaysUTC, formatDateOnly, parseDateOnly } from './week';

// Funciones puras (sin I/O) para los indicadores de Finanzas -- separadas de
// los use-cases a propósito, mismo criterio que body-progress-calculations.ts,
// para poder probarlas sin mockear repos.

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

// Patrimonio neto = liquidez - deuda total. A propósito NO suma crédito
// disponible: el crédito es capacidad de endeudarte, no dinero propio.
export function netWorth(walletBalance: number, debtTotal: number): number {
  return round2(walletBalance - debtTotal);
}

export function creditAvailable(creditLimit: number, amountOwed: number): number {
  return round2(creditLimit - amountOwed);
}

// null = sin presupuesto asignado ese mes -- "restante" no es 0, es "no
// calculable" (el llamador debe distinguir esto de un presupuesto real de $0).
export function budgetRemaining(budgetAmount: number, monthExpenseTotal: number): number {
  return round2(budgetAmount - monthExpenseTotal);
}

export function budgetPercentUsed(budgetAmount: number, monthExpenseTotal: number): number | null {
  if (budgetAmount <= 0) return null;
  return Math.round((monthExpenseTotal / budgetAmount) * 100);
}

export interface WeeklyFlow {
  income: number;
  expense: number;
}

export function weeklyBalance(flow: WeeklyFlow): number {
  return round2(flow.income - flow.expense);
}

// Ahorro neto = suma acumulada de (ingresos - gastos reales) por semana --
// calculado, no un log manual. Negativo si el usuario gastó más de lo que
// ingresó en el acumulado.
export function accumulatedSavings(flows: WeeklyFlow[]): number {
  return round2(flows.reduce((total, flow) => total + (flow.income - flow.expense), 0));
}

// Mismo cálculo que ya usaba ListFinanceAnnualIncomeUseCase, extraído acá
// para poder probarlo sin mockear repos. null = año anterior ausente o en 0
// (no se puede calcular un % de crecimiento contra nada).
export function annualGrowthPercent(current: number, previous: number | null): number | null {
  if (previous === null || previous === 0) return null;
  return Math.round(((current - previous) / previous) * 10000) / 100;
}

// Fecha en que cae un gasto mensual de día `day` en ese mes. Si el día no
// existe (ej. 31 en un mes de 30), se ajusta al último día del mes.
export function monthlyOccurrenceDate(year: number, month: number, day: number): string {
  const lastDayOfMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const clampedDay = Math.min(day, lastDayOfMonth);
  return `${year}-${String(month).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

export function toCents(value: number): number {
  return Math.round(value * 100);
}

// Cents of installment `number` (1..months). The leftover cents go one each to
// the first installments, so the installments add up exactly to the total.
export function installmentCents(totalCents: number, months: number, number: number): number {
  return Math.floor(totalCents / months) + (number <= totalCents % months ? 1 : 0);
}

export function unpaidInstallmentsCents(totalCents: number, months: number, paidCount: number): number {
  let cents = 0;
  for (let number = paidCount + 1; number <= months; number += 1) cents += installmentCents(totalCents, months, number);
  return cents;
}

// First date on or after `from` that falls on day `day` of a month.
export function nextMonthlyDate(day: number, from: string): string {
  const [year, month] = from.split('-').map(Number) as [number, number];
  const thisMonth = monthlyOccurrenceDate(year, month, day);
  if (thisMonth >= from) return thisMonth;
  return month === 12 ? monthlyOccurrenceDate(year + 1, 1, day) : monthlyOccurrenceDate(year, month + 1, day);
}

// A purchase enters the statement that closes on or after its date, and that
// statement is paid on the next due day. Without a cut-off day the purchase is
// paid on the first due day after it.
export function firstInstallmentDueDate(purchaseDate: string, cutOffDay: number | null, dueDay: number): string {
  const closing = cutOffDay === null ? purchaseDate : nextMonthlyDate(cutOffDay, purchaseDate);
  return nextMonthlyDate(dueDay, formatDateOnly(addDaysUTC(parseDateOnly(closing), 1)));
}

// One per month from the first one, on the card's due day.
export function installmentDueDate(firstDueDate: string, dueDay: number, number: number): string {
  const [year, month] = firstDueDate.split('-').map(Number) as [number, number];
  const target = new Date(Date.UTC(year, month - 1 + (number - 1), 1));
  return monthlyOccurrenceDate(target.getUTCFullYear(), target.getUTCMonth() + 1, dueDay);
}
