import { describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';
import { GetWeeklyLogYearUseCase } from '../../application/use-cases/weekly-log/get-weekly-log-year.use-case';
import { WeeklyLogController } from './weekly-log.controller';

function fakeResponse() {
  const res = { status: vi.fn(), json: vi.fn() };
  res.status.mockReturnValue(res);
  return res;
}

async function requestWeek(year: string, weekNumber: string) {
  const getWeek = { execute: vi.fn().mockResolvedValue({}) };
  const unused = {} as never;
  const controller = new WeeklyLogController(unused, getWeek as never, unused, unused, unused, unused, unused);
  const res = fakeResponse();

  await controller.getWeek(
    { params: { year, weekNumber }, user: { id: 'u1' } } as unknown as Request,
    res as unknown as Response,
  );
  return res.status.mock.calls[0]![0];
}

describe('weekly log weeks per year', () => {
  it('accepts week 53 only in a year that has it', async () => {
    expect(await requestWeek('2028', '53')).toBe(200);
    expect(await requestWeek('2026', '53')).toBe(400);
    expect(await requestWeek('2026', '52')).toBe(200);
  });

  it('lists every week of the year with its dates', async () => {
    const useCase = new GetWeeklyLogYearUseCase(
      { findDetailedByUserAndDateRange: vi.fn().mockResolvedValue([]) } as never,
      { find: vi.fn().mockResolvedValue(null) } as never,
    );

    const current = await useCase.execute('u1', 2026);
    expect(current.weeks).toHaveLength(52);
    expect(current.weeks[50]!.rangeLabel).toBe('19 – 25 dic');
    expect(current.weeks[51]!.rangeLabel).toBe('26 – 1 ene');
    expect((await useCase.execute('u1', 2027)).weeks[0]!.rangeLabel).toBe('2 – 8 ene');
    expect((await useCase.execute('u1', 2028)).weeks).toHaveLength(53);
  });
});
