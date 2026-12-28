import { describe, expect, it, vi } from 'vitest';
import { ActivitySuggestion } from '../../../domain/entities/activity-suggestion.entity';
import { GenerateSuggestionsUseCase } from './generate-suggestions.use-case';

const pattern = {
  routineId: 'r1',
  routineName: 'Trabajo',
  isSleep: false,
  weekdays: [0, 1, 2, 3, 4, 5, 6],
  sampleCount: 80,
  distinctWeeks: 8,
  matchRatio: 0.95,
  startTime: '08:00',
  endTime: '13:00',
  durationMinutes: 300,
  crossesMidnight: false,
  lastSeenDaysAgo: 1,
  startDispersionMinutes: 10,
  durationDispersionMinutes: 10,
  blocks: [
    { start: '08:00', end: '13:00' },
    { start: '16:00', end: '19:00' },
  ],
};

const pendingAt = (suggestedStartTime: string, suggestedEndTime: string) =>
  ActivitySuggestion.create({ id: 'old', userId: 'u1', suggestionType: 'update_routine', routineId: 'r1',
    suggestedStartTime, suggestedEndTime, confidence: 0.8, sampleCount: 80, distinctWeeks: 8, reason: 'x' });

const correction = (from: string, to: string) => ({
  originalValues: { suggestedStartTime: from, suggestedEndTime: '13:00' },
  finalValues: { suggestedStartTime: to, suggestedEndTime: '13:00' },
});

async function generate(pending: ActivitySuggestion | null, corrections: object[] = []) {
  const repository = {
    findPendingDuplicate: async () => pending,
    updatePendingDuplicatesStatus: vi.fn(),
    countRecentByStatusForTarget: async () => 0,
    save: vi.fn(),
  };
  const args = [
    { execute: async () => [] },
    { execute: async () => [pattern] },
    repository,
    { findRecentCorrectionsForTarget: async () => corrections },
    { find: async () => null },
    { findAllByUserId: async () => [{ id: 'r1', weekdays: null, linkedActivityId: null }] },
  ] as unknown as ConstructorParameters<typeof GenerateSuggestionsUseCase>;
  const created = await new GenerateSuggestionsUseCase(...args).execute('u1');
  return { repository, values: created[0]?.suggestedValuesSnapshot() };
}

describe('suggested schedule', () => {
  it('replaces a pending suggestion that still shows the old time', async () => {
    const { repository, values } = await generate(pendingAt('10:00', '14:00'));
    expect(repository.updatePendingDuplicatesStatus).toHaveBeenCalledWith('u1', expect.anything(), 'expired');
    expect(values).toMatchObject({ suggestedStartTime: '08:00', suggestedEndTime: '13:00' });
  });

  it('keeps a pending suggestion that is still current', async () => {
    const { repository, values } = await generate(pendingAt('08:00', '13:00'));
    expect(repository.save).not.toHaveBeenCalled();
    expect(repository.updatePendingDuplicatesStatus).not.toHaveBeenCalled();
    expect(values).toBeUndefined();
  });

  it('weighs the newest correction the most', async () => {
    // Repository order: newest first.
    const { values } = await generate(null, [correction('08:00', '09:00'), correction('08:00', '07:00')]);
    // (480*1 + 420*2 + 540*3) / 6
    expect(values!.suggestedStartTime).toBe('08:10');
  });

  it('does not blend in a correction that belongs to another block', async () => {
    const { values } = await generate(null, [correction('08:00', '16:00')]);
    expect(values!.suggestedStartTime).toBe('08:00');
  });
});
