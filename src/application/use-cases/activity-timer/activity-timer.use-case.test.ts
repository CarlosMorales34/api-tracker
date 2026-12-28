import { describe, expect, it } from 'vitest';
import { ActivityTimer, ActivityTimerRepository, TimerSegment } from '../../../domain/repositories/activity-timer.repository';
import { ActivityTimerUseCase } from './activity-timer.use-case';

function setup(available = true) {
  let running: ActivityTimer | null = null;
  const written: TimerSegment[] = [];
  const timers: ActivityTimerRepository = {
    isAvailable: async () => available,
    findByUser: async () => running,
    create: async (_userId, timer) => { running = timer; },
    delete: async () => { running = null; },
    finish: async (_userId, _timer, segments) => { written.push(...segments); running = null; },
  };
  const activities = { findById: async (id: string) => (id === 'none' ? null : { id, categoryId: id === 'foreign' ? 'theirs' : 'mine' }) };
  const categories = { findById: async (id: string) => ({ id, userId: id === 'mine' ? 'u' : 'other' }) };
  const useCase = new ActivityTimerUseCase(activities as any, categories as any, timers);
  const start = (date: string, time: string, activityId = 'a') => useCase.start('u', { activityId, date, time }, '2026-12-28');
  const stop = (date: string, time: string) => useCase.stop('u', { date, time }, '2026-12-28');
  return { useCase, start, stop, written, current: () => running };
}

describe('activity timer', () => {
  it('starting another one stops and saves the one running', async () => {
    const { start, written, current } = setup();
    await start('2026-12-28', '08:00');
    await start('2026-12-28', '08:45', 'b');

    expect(written).toEqual([{ date: '2026-12-28', start: '08:00', end: '08:45' }]);
    expect(current()).toEqual({ activityId: 'b', date: '2026-12-28', time: '08:45' });
  });

  it('starting the running activity again changes nothing', async () => {
    const { start, written, current } = setup();
    await start('2026-12-28', '08:00');
    await start('2026-12-28', '08:05');

    expect(written).toEqual([]);
    expect(current()).toEqual({ activityId: 'a', date: '2026-12-28', time: '08:00' });
  });

  it('asks for the end of a forgotten stopwatch before starting another', async () => {
    const { start, written, current } = setup();
    await start('2026-12-27', '08:00');

    await expect(start('2026-12-28', '09:00', 'b')).rejects.toThrow('16 h');
    expect(written).toEqual([]);
    expect(current()?.activityId).toBe('a');
  });

  it('refuses the activity of someone else or one that does not exist', async () => {
    const { start } = setup();
    await expect(start('2026-12-28', '08:00', 'foreign')).rejects.toThrow();
    await expect(start('2026-12-28', '08:00', 'none')).rejects.toThrow();
  });

  it('only starts today, give or take the device time zone', async () => {
    const { start } = setup();
    await expect(start('2026-12-30', '08:00')).rejects.toThrow();
    await expect(start('2026-12-20', '08:00')).rejects.toThrow();
  });

  it('writes the block when stopped', async () => {
    const { start, stop, written, current } = setup();
    await start('2026-12-28', '08:00');
    await stop('2026-12-28', '09:30');

    expect(written).toEqual([{ date: '2026-12-28', start: '08:00', end: '09:30' }]);
    expect(current()).toBeNull();
  });

  it('splits at midnight', async () => {
    const { start, stop, written } = setup();
    await start('2026-12-27', '23:00');
    await stop('2026-12-28', '01:15');

    expect(written).toEqual([
      { date: '2026-12-27', start: '23:00', end: '00:00' },
      { date: '2026-12-28', start: '00:00', end: '01:15' },
    ]);
  });

  it('ending exactly at midnight writes one block', async () => {
    const { start, stop, written } = setup();
    await start('2026-12-27', '23:00');
    await stop('2026-12-28', '00:00');

    expect(written).toEqual([{ date: '2026-12-27', start: '23:00', end: '00:00' }]);
  });

  it('writes nothing when stopped within the same minute', async () => {
    const { start, stop, written, current } = setup();
    await start('2026-12-28', '08:00');
    await stop('2026-12-28', '08:00');

    expect(written).toEqual([]);
    expect(current()).toBeNull();
  });

  it('keeps the timer when the end is before the start or a day or more after', async () => {
    const { start, stop, written, current } = setup();
    await start('2026-12-27', '08:00');

    await expect(stop('2026-12-27', '07:00')).rejects.toThrow();
    await expect(stop('2026-12-28', '08:00')).rejects.toThrow();
    expect(written).toEqual([]);
    expect(current()).not.toBeNull();
  });

  it('can be cancelled without writing', async () => {
    const { useCase, start, written, current } = setup();
    await start('2026-12-28', '08:00');
    await useCase.cancel('u');

    expect(current()).toBeNull();
    expect(written).toEqual([]);
  });

  it('says it is unavailable without the table', async () => {
    const { useCase, start } = setup(false);
    expect(await useCase.get('u')).toEqual({ available: false, timer: null });
    await expect(start('2026-12-28', '08:00')).rejects.toThrow();
  });
});
