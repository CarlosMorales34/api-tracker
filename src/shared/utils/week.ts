// Semana = sábado a viernes en todo el proyecto (Finanzas, Gastos diarios,
// Registro semanal). Todas las fechas se manejan en UTC-de-calendario (sin
// hora) para evitar que el timezone del proceso Node desplace el día — los
// valores vienen y van como `YYYY-MM-DD` puro.

const MONTH_ABBR_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export function parseDateOnly(value: string): Date {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(Date.UTC(year!, (month ?? 1) - 1, day ?? 1));
}

export function formatDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDaysUTC(date: Date, days: number): Date {
  const result = new Date(date.getTime());
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

// Sábado on/before `date`. getUTCDay(): 0=Dom..6=Sáb.
export function getWeekStart(date: Date): Date {
  const day = date.getUTCDay();
  const daysSinceSaturday = (day + 1) % 7;
  return addDaysUTC(date, -daysSinceSaturday);
}

export function getWeekRange(date: Date): { start: Date; end: Date } {
  const start = getWeekStart(date);
  return { start, end: addDaysUTC(start, 6) };
}

// Semana 1 del año = la que empieza el primer sábado on/after el 1 de enero,
// así la semana que cruza el año nuevo cierra el año anterior.
export function getYearWeek1Start(year: number): Date {
  const newYear = new Date(Date.UTC(year, 0, 1));
  return addDaysUTC(newYear, 6 - newYear.getUTCDay());
}

// 52, o 53 cuando el año tiene 53 sábados.
export function getWeeksInYear(year: number): number {
  const diffMs = getYearWeek1Start(year + 1).getTime() - getYearWeek1Start(year).getTime();
  return Math.round(diffMs / (7 * 86400000));
}

export function getWeekRangeForNumber(year: number, weekNumber: number): { start: Date; end: Date } {
  const week1Start = getYearWeek1Start(year);
  const start = addDaysUTC(week1Start, (weekNumber - 1) * 7);
  return { start, end: addDaysUTC(start, 6) };
}

// Semana + año de una fecha cualquiera (usa el año del sábado de esa semana
// como año de referencia, mismo criterio que el resto del proyecto).
export function getWeekNumberForDate(date: Date): { year: number; weekNumber: number } {
  const weekStart = getWeekStart(date);
  const year = weekStart.getUTCFullYear();
  const week1Start = getYearWeek1Start(year);
  const diffDays = Math.round((weekStart.getTime() - week1Start.getTime()) / 86400000);
  return { year, weekNumber: Math.floor(diffDays / 7) + 1 };
}

export function formatRangeLabel(start: Date, end: Date): string {
  return `${start.getUTCDate()} – ${end.getUTCDate()} ${MONTH_ABBR_ES[end.getUTCMonth()]}`;
}

// "Hoy" tal como lo vive el usuario en México (America/Mexico_City), no el
// día del timezone del proceso Node -- si el server corre en UTC (común en
// hosting), `new Date()` ya cruza medianoche 6h antes que en México, lo que
// reiniciaba rachas/contadores antes de que el día terminara localmente.
const APP_TIMEZONE = 'America/Mexico_City';

const todayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: APP_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function todayDateOnly(): string {
  // en-CA formatea como YYYY-MM-DD.
  return todayFormatter.format(new Date());
}

// "Hoy" para quien hace la petición: su dispositivo manda su fecha de
// calendario local. Solo se le cree si está a un día o menos de la de México
// (ningún timezone queda más lejos); si no, manda la de la app.
export function resolveUserToday(deviceDate?: string): string {
  const appToday = todayDateOnly();
  if (!deviceDate || !isValidDateOnly(deviceDate)) return appToday;
  const offsetMs = parseDateOnly(deviceDate).getTime() - parseDateOnly(appToday).getTime();
  return Math.abs(offsetMs) <= 86400000 ? deviceDate : appToday;
}

export function isValidDateOnly(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = parseDateOnly(value);
  return formatDateOnly(date) === value;
}
