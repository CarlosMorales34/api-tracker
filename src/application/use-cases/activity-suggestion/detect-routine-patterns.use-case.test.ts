import { describe, expect, it } from 'vitest';
import { addDaysUTC, formatDateOnly, parseDateOnly, todayDateOnly } from '../../../shared/utils/week';
import { DetectActivityPatternsUseCase } from './detect-activity-patterns.use-case';
import { DetectRoutinePatternsUseCase } from './detect-routine-patterns.use-case';

type Shift = [start: string, end: string];

// Days relative to today, so the fixtures always fall inside the lookback window.
function history(dayShifts: (index: number) => Shift[], days = 28) {
  const today = parseDateOnly(todayDateOnly());
  return Array.from({ length: days }, (_, index) => {
    const logDate = formatDateOnly(addDaysUTC(today, -(index + 1)));
    return dayShifts(index).map(([startTime, endTime]) => ({ logDate, startTime, endTime }));
  }).flat();
}

function detectRoutine(entries: ReturnType<typeof history>, isSleep = false) {
  const rows = entries.map((entry) => ({ ...entry, routineId: 'r1', routineName: 'Trabajo', isSleep }));
  return new DetectRoutinePatternsUseCase({ findTimesByUserAndDateRange: async () => rows } as never).execute('u1');
}

const twoBlocks = (): Shift[] => [
  ['08:00', '13:00'],
  ['16:00', '19:00'],
];

describe('usual schedule per block of the day', () => {
  it('suggests the first block of the day, never a midpoint between blocks', async () => {
    const [pattern] = await detectRoutine(history(twoBlocks));
    expect(pattern).toMatchObject({ startTime: '08:00', endTime: '13:00', durationMinutes: 300 });
    expect(pattern!.blocks).toEqual([
      { start: '08:00', end: '13:00' },
      { start: '16:00', end: '19:00' },
    ]);
    expect(pattern!.startDispersionMinutes).toBe(0);
  });

  it('does the same for manually logged activities', async () => {
    const rows = history(twoBlocks).map((entry) => ({ ...entry, activityId: 'a1', activityName: 'P', categoryId: 'c1' }));
    const [pattern] = await new DetectActivityPatternsUseCase({
      findManualTimesByUserAndDateRange: async () => rows,
    } as never).execute('u1');
    expect(pattern).toMatchObject({ startTime: '08:00', endTime: '13:00' });
  });

  it('keeps the first block at 08:00 when some days have a third shift or only one', async () => {
    const [pattern] = await detectRoutine(
      history((index) => {
        if (index % 7 === 0) return [['08:00', '10:00'], ['11:00', '13:00'], ['16:00', '19:00']];
        if (index % 7 === 1) return [['16:00', '19:00']];
        if (index % 7 === 2) return [['08:00', '13:00'], ['14:00', '16:00'], ['16:00', '19:00']];
        return twoBlocks();
      }),
    );
    expect(pattern!.startTime).toBe('08:00');
    expect(pattern!.blocks.map((block) => block.start)).toEqual(['08:00', '16:00']);
  });

  it('leaves a single daily shift as before', async () => {
    const [pattern] = await detectRoutine(history(() => [['09:00', '17:30']]));
    expect(pattern).toMatchObject({ startTime: '09:00', endTime: '17:30' });
    expect(pattern!.blocks).toEqual([{ start: '09:00', end: '17:30' }]);
  });

  it('leaves sleep that crosses midnight as before, ignoring naps', async () => {
    const [pattern] = await detectRoutine(
      history((index) => [['23:30', '07:30'], ...(index % 2 ? [['15:00', '16:00'] as Shift] : [])]),
      true,
    );
    expect(pattern).toMatchObject({ startTime: '23:30', endTime: '07:30', durationMinutes: 480, crossesMidnight: true });
    expect(pattern!.blocks).toEqual([{ start: '23:30', end: '07:30' }]);
  });
});
