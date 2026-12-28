import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PutRoutineLogUseCase } from './put-routine-log.use-case';

function makeUseCase(linkedActivityId: string | null = null) {
  const saved: { date: string; times: unknown[] }[] = [];
  const synced: { activityId: string; date: string; times: unknown[] }[] = [];
  const useCase = new PutRoutineLogUseCase(
    {
      findById: async () => ({
        userId: 'user-1',
        type: 'range',
        linkedActivityId,
        // Neither of these stops an older day from being filled in.
        weekdays: [1],
        startDate: '2026-12-28',
      }),
    } as any,
    { upsert: async (_id: string, date: string, times: unknown[]) => void saved.push({ date, times }) } as any,
    {
      syncRoutineTimes: async (activityId: string, date: string, _routine: string, times: unknown[]) =>
        void synced.push({ activityId, date, times }),
    } as any,
  );
  return { useCase, saved, synced };
}

describe('PutRoutineLogUseCase dates', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-12-28T05:30:00Z') });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('saves a past day outside the routine weekdays and before its start date', async () => {
    const { useCase, saved, synced } = makeUseCase('activity-1');
    const times = [{ start: '09:00', end: null }, { start: '23:00', end: '07:00' }];

    await useCase.execute('user-1', 'r', '2026-12-06', times);

    expect(saved).toEqual([{ date: '2026-12-06', times }]);
    expect(synced).toEqual([{ activityId: 'activity-1', date: '2026-12-06', times: [times[1]] }]);
  });

  it('rejects times on a future day without saving or reflecting them', async () => {
    const { useCase, saved, synced } = makeUseCase('activity-1');

    await expect(useCase.execute('user-1', 'r', '2026-12-28', [{ start: '09:00', end: '10:00' }])).rejects.toThrow(
      'future date',
    );
    expect([saved, synced]).toEqual([[], []]);
  });

  it("still lets a future day be cleared and accepts the user's local today", async () => {
    const { useCase, saved } = makeUseCase();

    await useCase.execute('user-1', 'r', '2027-01-05', []);
    await useCase.execute('user-1', 'r', '2026-12-28', [{ start: '09:00', end: null }], '2026-12-28');

    expect(saved.map((entry) => entry.date)).toEqual(['2027-01-05', '2026-12-28']);
  });
});
