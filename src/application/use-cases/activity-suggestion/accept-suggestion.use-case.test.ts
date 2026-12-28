import { describe, expect, it, vi } from 'vitest';
import { ActivitySuggestion } from '../../../domain/entities/activity-suggestion.entity';
import { AcceptSuggestionUseCase } from './accept-suggestion.use-case';

describe('suggestion feedback classification', () => {
  it.each([
    [{ logDate: '2026-10-01', suggestedStartTime: '08:00' }, 'accepted'],
    [{ logDate: '2026-10-01', suggestedStartTime: '09:00' }, 'accepted_with_changes'],
  ] as const)('distinguishes recording metadata from an actual time correction', async (finalValues, action) => {
    const suggestion = ActivitySuggestion.create({ id: 'suggestion', userId: 'user', suggestionType: 'fill_activity_fields',
      suggestedStartTime: '08:00', confidence: 0.8, sampleCount: 20, distinctWeeks: 4, reason: 'Observed pattern' });
    const save = vi.fn();
    const args = [
      { findById: async () => suggestion, updateStatus: vi.fn() }, { save }, {}, {}, {}, {},
    ] as unknown as ConstructorParameters<typeof AcceptSuggestionUseCase>;
    await new AcceptSuggestionUseCase(...args).execute('user', 'suggestion', { finalValues });
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ action }));
  });
});

describe('accepting a routine suggestion with several blocks', () => {
  it('records every block on the chosen date', async () => {
    const suggestion = ActivitySuggestion.create({ id: 'suggestion', userId: 'user', suggestionType: 'update_routine',
      routineId: 'r1', suggestedStartTime: '08:00', suggestedEndTime: '13:00', confidence: 0.8, sampleCount: 20,
      distinctWeeks: 4, reason: 'Observed pattern' });
    const putRoutineLog = vi.fn();
    const args = [
      { findById: async () => suggestion, updateStatus: vi.fn() }, { save: vi.fn() }, {}, {},
      { execute: vi.fn() }, { execute: putRoutineLog },
    ] as unknown as ConstructorParameters<typeof AcceptSuggestionUseCase>;
    await new AcceptSuggestionUseCase(...args).execute('user', 'suggestion', {
      finalValues: { logDate: '2026-10-01', additionalBlocks: [{ start: '16:00', end: '19:00' }, { start: 'bad' }] },
    });
    expect(putRoutineLog).toHaveBeenCalledWith('user', 'r1', '2026-10-01', [
      { start: '08:00', end: '13:00' },
      { start: '16:00', end: '19:00' },
    ], expect.any(String));
  });
});

describe('accepting a routine suggestion for a date the user has not reached', () => {
  const suggestion = () => ActivitySuggestion.create({ id: 'suggestion', userId: 'user', suggestionType: 'update_routine',
    routineId: 'r1', suggestedStartTime: '08:00', suggestedEndTime: '09:00', confidence: 0.8, sampleCount: 20,
    distinctWeeks: 4, reason: 'Observed pattern' });

  function setup() {
    const writes = { status: vi.fn(), feedback: vi.fn(), routine: vi.fn(), log: vi.fn() };
    const args = [
      { findById: async () => suggestion(), updateStatus: writes.status }, { save: writes.feedback }, {}, {},
      { execute: writes.routine }, { execute: writes.log },
    ] as unknown as ConstructorParameters<typeof AcceptSuggestionUseCase>;
    return { writes, useCase: new AcceptSuggestionUseCase(...args) };
  }

  it('is rejected before anything is written', async () => {
    const { writes, useCase } = setup();
    await expect(useCase.execute('user', 'suggestion', { finalValues: { logDate: '2026-10-02' } }, '2026-10-01'))
      .rejects.toThrow('Cannot log times on a future date');
    for (const write of Object.values(writes)) expect(write).not.toHaveBeenCalled();
  });

  it('is accepted when it is today on the device', async () => {
    const { writes, useCase } = setup();
    await useCase.execute('user', 'suggestion', { finalValues: { logDate: '2026-10-02' } }, '2026-10-02');
    expect(writes.log).toHaveBeenCalledWith('user', 'r1', '2026-10-02', [{ start: '08:00', end: '09:00' }], '2026-10-02');
  });
});
