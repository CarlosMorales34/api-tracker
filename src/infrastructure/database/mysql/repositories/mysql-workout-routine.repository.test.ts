import { describe, expect, it } from 'vitest';
import { createWorkoutRoutineSchema } from '../../../../presentation/validators/workout-routine.validators';
import { MysqlWorkoutRoutineRepository } from './mysql-workout-routine.repository';

const exercise = (name: string, supersetWithNext?: boolean) => ({
  exerciseId: `id-${name}`,
  name,
  targetSets: 3,
  targetReps: 10,
  suggestedWeight: 20,
  isBodyweight: false,
  ...(supersetWithNext === undefined ? {} : { supersetWithNext }),
});

// Stand-in for the pool: keeps the inserted routine rows and reads them back.
function fakePool(hasColumn: boolean) {
  const rows: Record<string, unknown>[] = [];
  const query = async (sql: string, params: any[] = []): Promise<any> => {
    if (sql.startsWith('SHOW COLUMNS')) return [hasColumn ? [{}] : []];
    if (sql.includes('INSERT INTO workout_routine_exercises')) {
      const columns = sql.slice(sql.indexOf('(') + 1, sql.indexOf(')')).split(',').map((c) => c.trim());
      rows.push(Object.fromEntries(columns.map((column, i) => [column, params[i]])));
      return [{}];
    }
    if (sql.includes('FROM workout_routine_exercises')) {
      return [rows.map((row) => (sql.includes('wre.superset_with_next') ? row : { ...row, superset_with_next: 0 }))];
    }
    if (sql.includes('FROM workout_routines')) return [[{ id: params[0], user_id: 'u', name: 'Push', weekday: 1, weekdays: '[1]' }]];
    if (sql.includes('FROM exercise_catalog')) return [[{ id: params[0], name: String(params[0]).slice(3) }]];
    return [{ affectedRows: 1 }];
  };
  const connection = { query, beginTransaction: async () => {}, commit: async () => {}, rollback: async () => {}, release: () => {} };
  return { pool: { query, getConnection: async () => connection } as any, rows };
}

const input = (exercises: ReturnType<typeof exercise>[]) => ({ name: 'Push', weekday: 1, weekdays: [1], exercises });
const links = (routine: { toJSON: () => { exercises: { supersetWithNext: boolean }[] } }) =>
  routine.toJSON().exercises.map((ex) => ex.supersetWithNext);

describe('routine supersets', () => {
  it('saves which exercise is joined with the next one, never the last', async () => {
    const db = fakePool(true);
    const routine = await new MysqlWorkoutRoutineRepository(db.pool).create(
      'u',
      input([exercise('a', true), exercise('b'), exercise('c', true)]),
    );

    expect(db.rows.map((row) => row.superset_with_next)).toEqual([true, false, false]);
    expect(links(routine)).toEqual([true, false, false]);
  });

  it('keeps working on a database without the column', async () => {
    const db = fakePool(false);
    const routine = await new MysqlWorkoutRoutineRepository(db.pool).create('u', input([exercise('a', true), exercise('b')]));

    expect(db.rows.every((row) => !('superset_with_next' in row))).toBe(true);
    expect(links(routine)).toEqual([false, false]);
  });

  it('accepts the flag in the API and defaults it to false', () => {
    const parsed = createWorkoutRoutineSchema.parse(
      input([exercise('a', true), exercise('b')].map((ex) => ({ ...ex, exerciseId: null as any }))),
    );

    expect(parsed.exercises.map((ex: any) => ex.supersetWithNext)).toEqual([true, false]);
  });
});
