import { describe, expect, it } from 'vitest';
import { ActivitySuggestion } from '../../../domain/entities/activity-suggestion.entity';
import { ListSuggestionsUseCase } from './list-suggestions.use-case';

const suggestion = ActivitySuggestion.create({ id: 's1', userId: 'u1', suggestionType: 'update_routine', routineId: 'r1',
  suggestedStartTime: '08:00', suggestedEndTime: '13:00', confidence: 0.8, sampleCount: 80, distinctWeeks: 8, reason: 'x' });
const blocks = [
  { start: '08:00', end: '13:00' },
  { start: '16:00', end: '19:00' },
];

function list(detectRoutines: () => Promise<unknown>) {
  const args = [
    { findPendingByUser: async () => [suggestion] },
    { execute: async () => [] },
    { execute: detectRoutines },
  ] as unknown as ConstructorParameters<typeof ListSuggestionsUseCase>;
  return new ListSuggestionsUseCase(...args).execute('u1');
}

describe('pending suggestions', () => {
  it('carries the other usual blocks of the day', async () => {
    const [listed] = await list(async () => [{ routineId: 'r1', blocks }]);
    expect(listed).toMatchObject({ id: 's1', suggestedStartTime: '08:00', additionalBlocks: [blocks[1]] });
  });

  it('still lists them when pattern detection fails', async () => {
    const [listed] = await list(async () => Promise.reject(new Error('boom')));
    expect(listed).toMatchObject({ id: 's1', additionalBlocks: [] });
  });
});
