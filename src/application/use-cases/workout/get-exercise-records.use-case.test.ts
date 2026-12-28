import { describe, expect, it, vi } from 'vitest';
import { GetExerciseRecordsUseCase } from './get-exercise-records.use-case';
import { ExerciseSessionEntry, WorkoutRepository } from '../../../domain/repositories/workout.repository';

function entry(overrides: Partial<ExerciseSessionEntry>): ExerciseSessionEntry {
  return {
    exerciseId: 'bench',
    name: 'Press banca',
    workoutDate: '2026-12-20',
    weight: 100,
    isBodyweight: false,
    sets: 1,
    reps: [10],
    ...overrides,
  };
}

// Entries arrive newest session first.
async function records(entries: ExerciseSessionEntry[]) {
  const findExerciseEntries = vi.fn().mockResolvedValue(entries);
  return new GetExerciseRecordsUseCase({ findExerciseEntries } as unknown as WorkoutRepository).execute('user-1');
}

describe('GetExerciseRecordsUseCase', () => {
  it('reports the heaviest set and when it was first lifted', async () => {
    const [bench] = await records([
      entry({ workoutDate: '2026-12-20', weight: 120, sets: 2, reps: [3, 8], setWeights: [120, 100] }),
      entry({ workoutDate: '2026-12-10', weight: 120, reps: [2] }),
      entry({ workoutDate: '2026-12-01' }),
    ]);
    expect(bench!.maxWeight).toEqual({ value: 120, date: '2026-12-10' });
  });

  it('estimates the best one-rep max set by set, a single rep being the weight itself', async () => {
    const [bench] = await records([
      entry({ workoutDate: '2026-12-20', weight: 130, sets: 2, reps: [1, 10], setWeights: [130, 100] }),
      entry({ workoutDate: '2026-12-01', weight: 110, reps: [6] }),
    ]);
    // 100x10 -> 133.3, 110x6 -> 132, 130x1 -> 130
    expect(bench!.bestOneRepMax).toEqual({ value: 133.3, weight: 100, reps: 10, date: '2026-12-20' });
  });

  it('counts best reps at bodyweight only from sets without extra weight', async () => {
    const [pullUps] = await records([
      entry({ exerciseId: 'pull', name: 'Dominadas', isBodyweight: true, weight: 20, sets: 2, reps: [15, 4], setWeights: [null, 20] }),
    ]);
    expect(pullUps).toMatchObject({
      bestBodyweightReps: { value: 15, date: '2026-12-20' },
      maxWeight: { value: 20, date: '2026-12-20' },
      bestOneRepMax: null,
    });
  });

  it('ignores sets with no reps and leaves out exercises with nothing to record', async () => {
    expect(await records([entry({ reps: [0] }), entry({ exerciseId: 'row', name: 'Remo', weight: null })])).toEqual([]);
  });

  it('keeps each exercise apart, matching uncatalogued ones by normalized name', async () => {
    const result = await records([
      entry({}),
      entry({ exerciseId: null, name: 'Jalón  al pecho', weight: 80 }),
      entry({ exerciseId: null, name: 'jalon al pecho', weight: 90 }),
    ]);
    expect(result.map((row) => [row.name, row.maxWeight!.value])).toEqual([['Press banca', 100], ['Jalón  al pecho', 90]]);
  });
});
