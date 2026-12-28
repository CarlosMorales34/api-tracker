import { describe, expect, it, vi } from 'vitest';
import { CreateWorkoutUseCase } from './create-workout.use-case';
import { UpdateWorkoutUseCase } from './update-workout.use-case';
import { WorkoutExercise } from '../../../domain/entities/workout.entity';
import { WorkoutRepository } from '../../../domain/repositories/workout.repository';

const base = { name: 'Press banca', sets: 3, reps: [10, 8, 6] };

async function createdExercise(exercise: { weight: number | null; setWeights?: (number | null)[] | null }) {
  const create = vi.fn().mockResolvedValue({});
  await new CreateWorkoutUseCase({ create } as unknown as WorkoutRepository).execute('user-1', {
    durationSeconds: 60,
    comments: null,
    exercises: [{ ...base, ...exercise }],
  });
  return create.mock.calls[0]![1].exercises[0];
}

async function updatedExercise(exercise: { weight: number | null; setWeights?: (number | null)[] | null }) {
  const update = vi.fn().mockResolvedValue({});
  await new UpdateWorkoutUseCase({ update } as unknown as WorkoutRepository).execute('user-1', 'workout-1', {
    workoutDate: '2026-12-20',
    durationSeconds: 60,
    comments: null,
    exercises: [{ ...base, ...exercise }],
  });
  return update.mock.calls[0]![2].exercises[0];
}

describe.each([
  ['create', createdExercise],
  ['update', updatedExercise],
])('per-set weights on %s', (_name, save) => {
  it('keeps each set weight and reports the heaviest one as the exercise weight', async () => {
    expect(await save({ weight: 100, setWeights: [100, 120, 110] })).toMatchObject({ weight: 120, setWeights: [100, 120, 110] });
  });

  it('stores a single weight when every set uses the same one', async () => {
    expect(await save({ weight: null, setWeights: [95, 95, 95] })).toMatchObject({ weight: 95, setWeights: null });
  });

  it('accepts the old payload with only one weight', async () => {
    expect(await save({ weight: 135 })).toMatchObject({ weight: 135, setWeights: null });
  });
});

describe('WorkoutExercise', () => {
  const row = { id: 'e', workoutId: 'w', name: 'Press banca', isBodyweight: false, sets: 3, reps: [10, 8, 6], sortOrder: 0 };

  it('reads an existing row as the single weight on every set', () => {
    const exercise = WorkoutExercise.fromPersistence({ ...row, weight: 100, setWeights: null });
    expect(exercise.toJSON().setWeights).toEqual([100, 100, 100]);
    expect(exercise.volume).toBe(2400);
  });

  it('computes volume set by set', () => {
    const exercise = WorkoutExercise.fromPersistence({ ...row, weight: 120, setWeights: [100, 120, null] });
    expect(exercise.toJSON().setWeights).toEqual([100, 120, null]);
    expect(exercise.volume).toBe(100 * 10 + 120 * 8);
  });
});
