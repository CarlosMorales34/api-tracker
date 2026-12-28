import { MoneyEntryRecurrence } from '../../domain/entities/money-entry.entity';
import { addDaysUTC, formatDateOnly, parseDateOnly } from './week';

// Suma `months` a una fecha UTC, ajustando al último día del mes destino si
// el día original no existe ahí (ej. 31 de enero + 1 mes = 28/29 de
// febrero, no 3 de marzo) -- mismo criterio que clampToMonthEnd en
// get-finance-week-summary.use-case.ts.
function addMonthsUTC(date: Date, months: number): Date {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + months;
  const day = date.getUTCDate();
  const lastDayOfTargetMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(day, lastDayOfTargetMonth)));
}

function lastDayOfMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

function isQuincena(date: Date): boolean {
  const day = date.getUTCDate();
  return day === 15 || day === lastDayOfMonth(date.getUTCFullYear(), date.getUTCMonth());
}

// A quincena is day 15 and the last day of each month.
export function quincenaAfter(dateIso: string): string {
  let next = addDaysUTC(parseDateOnly(dateIso), 1);
  while (!isQuincena(next)) next = addDaysUTC(next, 1);
  return formatDateOnly(next);
}

// The quincena an entry stands for. Entries only store the Saturday of their
// week: it is the quincena inside that week, else the one nearest to it.
export function coveredQuincena(dateIso: string): string {
  const start = parseDateOnly(dateIso);
  // Week days first, then outwards from the middle of the week.
  const offsets = [0, 1, 2, 3, 4, 5, 6, -1, 7, -2, 8, -3, 9, -4, 10, -5];
  const offset = offsets.find((days) => isQuincena(addDaysUTC(start, days)));
  return formatDateOnly(addDaysUTC(start, offset ?? 0));
}

function step(date: Date, recurrence: Exclude<MoneyEntryRecurrence, 'unique'>): Date {
  if (recurrence === 'weekly') return addDaysUTC(date, 7);
  if (recurrence === 'biweekly') return addDaysUTC(date, 14);
  if (recurrence === 'semimonthly') return parseDateOnly(quincenaAfter(formatDateOnly(date)));
  return addMonthsUTC(date, recurrence === 'monthly' ? 1 : 12);
}

// Occurrences that come after the one recorded at `originalDateIso`, oldest
// first, up to and including `untilIso`.
export function occurrencesAfter(
  originalDateIso: string,
  recurrence: MoneyEntryRecurrence,
  untilIso: string,
): string[] {
  if (recurrence === 'unique') return [];

  const recorded = recurrence === 'semimonthly' ? coveredQuincena(originalDateIso) : originalDateIso;
  const dates: string[] = [];
  let next = step(parseDateOnly(recorded), recurrence);
  while (formatDateOnly(next) <= untilIso) {
    dates.push(formatDateOnly(next));
    next = step(next, recurrence);
  }
  return dates;
}

// Próxima fecha, estrictamente después de `todayIso`, en la que un ingreso
// recurrente creado en `originalDateIso` volvería a ocurrir -- null para
// 'unique' (no se repite). Puramente informativo (no genera filas nuevas).
export function nextOccurrence(originalDateIso: string, recurrence: MoneyEntryRecurrence, todayIso: string): string | null {
  if (recurrence === 'unique') return null;

  const today = parseDateOnly(todayIso);
  let next = parseDateOnly(originalDateIso);
  if (recurrence === 'semimonthly') next = step(parseDateOnly(coveredQuincena(originalDateIso)), recurrence);

  while (next.getTime() <= today.getTime()) next = step(next, recurrence);

  return formatDateOnly(next);
}
