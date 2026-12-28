import { describe, expect, it, vi } from 'vitest';
import { GetLastExercisePerformanceUseCase } from './get-last-exercise-performance.use-case';
import { ExerciseSessionEntry, WorkoutRepository } from '../../../domain/repositories/workout.repository';

function entry(overrides: Partial<ExerciseSessionEntry>): ExerciseSessionEntry {
  return {
    exerciseId: 'bench',
    name: 'Press banca',
    workoutDate: '2026-12-20',
    weight: 135,
    isBodyweight: false,
    sets: 3,
    reps: [10, 10, 8],
    ...overrides,
  };
}

// The repository returns entries newest session first, in form order within a session.
function makeUseCase(entries: ExerciseSessionEntry[]) {
  const findExerciseEntries = vi.fn().mockResolvedValue(entries);
  const useCase = new GetLastExercisePerformanceUseCase({ findExerciseEntries } as unknown as WorkoutRepository);
  return { useCase, findExerciseEntries };
}

describe('GetLastExercisePerformanceUseCase', () => {
  it('returns only the most recent session of each exercise, with weight and reps per set', async () => {
    const latest = entry({ workoutDate: '2026-12-20', weight: 140, sets: 4, reps: [8, 8, 7, 6] });
    const { useCase } = makeUseCase([latest, entry({ workoutDate: '2026-12-13' })]);

    expect(await useCase.execute('user-1')).toEqual([latest]);
  });

  it('keeps an exercise last done long ago, however many sessions came after it', async () => {
    const recent = Array.from({ length: 60 }, () => entry({}));
    const old = entry({ exerciseId: 'squat', name: 'Sentadilla', workoutDate: '2026-02-01' });
    const { useCase, findExerciseEntries } = makeUseCase([...recent, old]);

    expect(await useCase.execute('user-1')).toContainEqual(old);
    expect(findExerciseEntries).toHaveBeenCalledWith('user-1');
  });

  it('takes the first block when a session repeats an exercise', async () => {
    const first = entry({ weight: 95 });
    const { useCase } = makeUseCase([first, entry({ weight: 135 })]);

    expect(await useCase.execute('user-1')).toEqual([first]);
  });

  it('groups entries without a catalog id by normalized name', async () => {
    const latest = entry({ exerciseId: null, name: 'Jalón  al pecho' });
    const { useCase } = makeUseCase([latest, entry({ exerciseId: null, name: 'jalon al pecho', workoutDate: '2026-12-01' })]);

    expect(await useCase.execute('user-1')).toEqual([latest]);
  });
});
