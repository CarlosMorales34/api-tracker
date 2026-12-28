import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PutActivityLogUseCase } from './put-activity-log.use-case';

const block = { start: '09:00', end: '10:00' };

function makeUseCase() {
  const saved: { date: string; times: unknown[] }[] = [];
  const useCase = new PutActivityLogUseCase(
    // Created long after the days being filled in.
    { findById: async () => ({ id: 'a', categoryId: 'c', createdAt: new Date('2026-12-28T12:00:00Z') }) } as any,
    { findById: async () => ({ userId: 'user-1' }) } as any,
    {
      upsertManualTimes: async (_id: string, date: string, times: unknown[]) => void saved.push({ date, times }),
      findHoursByActivityIdsAndDate: async () => new Map(),
      findTimesByActivityIdsAndDate: async () => new Map(),
    } as any,
  );
  return { useCase, saved };
}

describe('PutActivityLogUseCase dates', () => {
  beforeEach(() => {
    // 05:30 UTC on the 28th: still the 27th in Mexico City.
    vi.useFakeTimers({ now: new Date('2026-12-28T05:30:00Z') });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('saves any past day, even one before the activity existed', async () => {
    const { useCase, saved } = makeUseCase();

    await useCase.execute('user-1', 'a', '2025-03-02', [block]);
    await useCase.execute('user-1', 'a', '2026-12-27', [block]);

    expect(saved.map((entry) => entry.date)).toEqual(['2025-03-02', '2026-12-27']);
  });

  it('rejects times on a future day without saving them', async () => {
    const { useCase, saved } = makeUseCase();

    await expect(useCase.execute('user-1', 'a', '2026-12-28', [block])).rejects.toThrow('future date');
    expect(saved).toEqual([]);
  });

  it('still lets a future day be cleared', async () => {
    const { useCase, saved } = makeUseCase();

    await useCase.execute('user-1', 'a', '2027-01-05', []);

    expect(saved).toEqual([{ date: '2027-01-05', times: [] }]);
  });

  it("accepts the user's local today when it is ahead of the app's", async () => {
    const { useCase, saved } = makeUseCase();

    await useCase.execute('user-1', 'a', '2026-12-28', [block], '2026-12-28');

    expect(saved).toHaveLength(1);
  });
});
