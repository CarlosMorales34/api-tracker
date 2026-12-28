import { describe, expect, it } from 'vitest';
import { createWorkoutSchema, updateWorkoutSchema } from './workout.validators';

const exercise = { name: 'Press banca', weight: 100, sets: 2, reps: [10, 8] };
const body = { workoutDate: '2026-12-20', durationSeconds: 60, comments: null, exercises: [exercise] };

describe.each([
  ['create', createWorkoutSchema],
  ['update', updateWorkoutSchema],
])('%s workout validation', (_name, schema) => {
  it('accepts the old payload without per-set weights', () => {
    expect(schema.safeParse(body).success).toBe(true);
  });

  it('rejects a duration of 0', () => {
    expect(schema.safeParse({ ...body, durationSeconds: 0 }).success).toBe(false);
  });

  it('rejects 0 reps in any set', () => {
    expect(schema.safeParse({ ...body, exercises: [{ ...exercise, reps: [10, 0] }] }).success).toBe(false);
  });

  it('keeps per-set weights that match the number of sets', () => {
    const parsed = schema.parse({ ...body, exercises: [{ ...exercise, setWeights: [100, null] }] });
    expect(parsed.exercises[0]).toMatchObject({ setWeights: [100, null] });
  });

  it('rejects per-set weights that do not match the number of sets', () => {
    expect(schema.safeParse({ ...body, exercises: [{ ...exercise, setWeights: [100] }] }).success).toBe(false);
  });
});
