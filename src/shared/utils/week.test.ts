import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  addDaysUTC,
  formatDateOnly,
  getWeekNumberForDate,
  getWeekRange,
  getWeekRangeForNumber,
  getWeekStart,
  getWeeksInYear,
  getYearWeek1Start,
  isValidDateOnly,
  parseDateOnly,
  resolveUserToday,
} from './week';

describe('week.ts', () => {
  it('getWeekStart siempre devuelve un sábado (0=domingo..6=sábado, sábado=6)', () => {
    // 2026-09-10 es jueves
    const thursday = parseDateOnly('2026-09-10');
    const start = getWeekStart(thursday);
    expect(start.getUTCDay()).toBe(6);
    expect(formatDateOnly(start)).toBe('2026-09-05');
  });

  it('getWeekStart de un sábado se devuelve a sí mismo', () => {
    const saturday = parseDateOnly('2026-09-05');
    expect(formatDateOnly(getWeekStart(saturday))).toBe('2026-09-05');
  });

  it('getWeekRange devuelve sábado a viernes (6 días después)', () => {
    const { start, end } = getWeekRange(parseDateOnly('2026-09-10'));
    expect(formatDateOnly(start)).toBe('2026-09-05');
    expect(formatDateOnly(end)).toBe('2026-09-11');
    expect(end.getUTCDay()).toBe(5); // viernes
  });

  it('week 1 is the first one that starts inside the year', () => {
    expect(formatDateOnly(getYearWeek1Start(2026))).toBe('2026-01-03');
    expect(formatDateOnly(getYearWeek1Start(2027))).toBe('2027-01-02');
    // 2028 starts on a Saturday.
    expect(formatDateOnly(getYearWeek1Start(2028))).toBe('2028-01-01');
  });

  it('numbers the weeks around the 2026-2027 change', () => {
    const numberOf = (value: string) => getWeekNumberForDate(parseDateOnly(value));
    expect(numberOf('2026-12-19')).toEqual({ year: 2026, weekNumber: 51 });
    expect(numberOf('2026-12-26')).toEqual({ year: 2026, weekNumber: 52 });
    expect(numberOf('2027-01-01')).toEqual({ year: 2026, weekNumber: 52 });
    expect(numberOf('2027-01-02')).toEqual({ year: 2027, weekNumber: 1 });
    expect(numberOf('2027-01-08')).toEqual({ year: 2027, weekNumber: 1 });
  });

  it('a year with 53 Saturdays has 53 weeks', () => {
    expect(getWeeksInYear(2026)).toBe(52);
    expect(getWeeksInYear(2027)).toBe(52);
    expect(getWeeksInYear(2028)).toBe(53);
  });

  it('getWeekNumberForDate y getWeekRangeForNumber son inversas entre sí', () => {
    const date = parseDateOnly('2026-09-10');
    const { year, weekNumber } = getWeekNumberForDate(date);
    const range = getWeekRangeForNumber(year, weekNumber);
    expect(formatDateOnly(range.start)).toBe(formatDateOnly(getWeekStart(date)));
  });

  it('getWeekNumberForDate: el año de la semana es el de su sábado de inicio, no el de la fecha', () => {
    // 2026-01-01 cae en la semana que empieza el sábado 2025-12-27.
    expect(getWeekNumberForDate(parseDateOnly('2026-01-01'))).toEqual({ year: 2025, weekNumber: 52 });
  });

  it('addDaysUTC no se ve afectado por límites de mes/año', () => {
    expect(formatDateOnly(addDaysUTC(parseDateOnly('2025-12-30'), 5))).toBe('2026-01-04');
  });

  it('isValidDateOnly rechaza fechas de calendario inexistentes', () => {
    expect(isValidDateOnly('2026-02-30')).toBe(false);
    expect(isValidDateOnly('2026-09-10')).toBe(true);
    expect(isValidDateOnly('not-a-date')).toBe(false);
  });
});

describe('resolveUserToday', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  // 05:30 UTC on the 28th: still the 27th at 23:30 in Mexico City.
  const lateNight = () => vi.useFakeTimers({ now: new Date('2026-12-28T05:30:00Z') });

  it('uses the Mexico City day, not the UTC one, when the device says nothing', () => {
    lateNight();
    expect(resolveUserToday()).toBe('2026-12-27');
  });

  it('trusts a device date within a day of the app date', () => {
    lateNight();
    expect(resolveUserToday('2026-12-28')).toBe('2026-12-28');
    expect(resolveUserToday('2026-12-26')).toBe('2026-12-26');
  });

  it('ignores a device date that no timezone could have', () => {
    lateNight();
    expect(resolveUserToday('2026-12-29')).toBe('2026-12-27');
    expect(resolveUserToday('2026-12-20')).toBe('2026-12-27');
    expect(resolveUserToday('not-a-date')).toBe('2026-12-27');
  });
});
