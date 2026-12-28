import { describe, expect, it } from 'vitest';
import { Pool } from 'mysql2/promise';
import { MysqlWorkoutRepository } from './mysql-workout.repository';
import { DomainError } from '../../../../domain/errors/domain.error';

// A database where migration 041 has not run: workout_exercises has no set_weights.
function unmigratedPool() {
  const statements: string[] = [];
  const query = async (sql: string) => {
    statements.push(sql);
    if (/SHOW COLUMNS/.test(sql)) return [[]];
    if (/(?<!NULL AS )set_weights/.test(sql)) throw Object.assign(new Error('Unknown column'), { code: 'ER_BAD_FIELD_ERROR' });
    if (/FROM workout_exercises/.test(sql) && /SELECT/.test(sql)) {
      return [[{ exercise_id: 'bench', name: 'Press banca', workout_date: '2026-12-20', weight: '100.00', is_bodyweight: 0, sets: 2, reps: '[10,8]', set_weights: null }]];
    }
    if (/FROM workouts/.test(sql)) return [[{ id: 'w', user_id: 'u', workout_date: '2026-12-20', source_routine_id: null, duration_seconds: 60, comments: null }]];
    if (/FROM exercise_catalog/.test(sql)) return [[{ id: 'bench', name: 'Press banca' }]];
    return [{ affectedRows: 1 }];
  };
  const connection = { query, beginTransaction: async () => {}, commit: async () => {}, rollback: async () => {}, release: () => {} };
  return { pool: { query, getConnection: async () => connection } as unknown as Pool, statements };
}

const workout = (setWeights: number[] | null) => ({
  workoutDate: '2026-12-20',
  sourceRoutineId: null,
  durationSeconds: 60,
  comments: null,
  exercises: [{ exerciseId: 'bench', name: 'Press banca', weight: 100, isBodyweight: false, sets: 2, reps: [10, 8], setWeights }],
});

describe('MysqlWorkoutRepository before migration 041', () => {
  it('reads history with no per-set weights', async () => {
    const [entry] = await new MysqlWorkoutRepository(unmigratedPool().pool).findExerciseEntries('u');
    expect(entry).toMatchObject({ weight: 100, setWeights: [100, 100] });
  });

  it('saves a workout with a single weight', async () => {
    const { pool } = unmigratedPool();
    await expect(new MysqlWorkoutRepository(pool).create('u', workout(null))).resolves.toBeDefined();
  });

  it('refuses per-set weights instead of dropping them', async () => {
    const { pool, statements } = unmigratedPool();
    await expect(new MysqlWorkoutRepository(pool).create('u', workout([90, 100]))).rejects.toThrow(DomainError);
    expect(statements.some((sql) => /INSERT INTO workout_exercises/.test(sql))).toBe(false);
  });
});
