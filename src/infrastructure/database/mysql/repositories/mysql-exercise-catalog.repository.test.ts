import { describe, expect, it } from 'vitest';
import { DomainError, NotFoundError } from '../../../../domain/errors/domain.error';
import { muscleGroupSchema } from '../../../../presentation/validators/exercise-catalog.validators';
import { MysqlExerciseCatalogRepository } from './mysql-exercise-catalog.repository';

// Stand-in for the pool of a database with or without migration 047.
function fakePool(hasColumn: boolean) {
  const rows = [{ id: 'bench', name: 'Press de banca', record_count: 2, muscle_group: null as string | null }];
  const query = async (sql: string, params: unknown[] = []): Promise<any> => {
    if (sql.startsWith('SHOW COLUMNS')) return [hasColumn ? [{}] : []];
    if (!hasColumn && sql.includes('muscle_group')) throw Object.assign(new Error('Unknown column'), { code: 'ER_BAD_FIELD_ERROR' });
    if (sql.startsWith('UPDATE')) {
      const row = rows.find((item) => item.id === params[1]);
      if (row) row.muscle_group = params[0] as string | null;
      return [{ affectedRows: row ? 1 : 0 }];
    }
    if (sql.includes('FROM exercise_aliases')) return [[]];
    return [rows.map(({ muscle_group, ...row }) => (sql.includes('muscle_group') ? { ...row, muscle_group } : row))];
  };
  return new MysqlExerciseCatalogRepository({ query } as any);
}

describe('exercise catalog muscle group', () => {
  it('saves, lists and clears the group of an exercise', async () => {
    const repository = fakePool(true);
    expect((await repository.list('u'))[0]).toMatchObject({ muscleGroup: null });
    await repository.setMuscleGroup('u', 'bench', 'Pecho');
    expect((await repository.list('u'))[0]).toMatchObject({ muscleGroup: 'Pecho', recordCount: 2 });
    await repository.setMuscleGroup('u', 'bench', null);
    expect((await repository.list('u'))[0]).toMatchObject({ muscleGroup: null });
    await expect(repository.setMuscleGroup('u', 'other', 'Pecho')).rejects.toThrow(NotFoundError);
  });

  it('lists as before on a database without the column, and says why it cannot classify', async () => {
    const repository = fakePool(false);
    expect(await repository.list('u')).toEqual([{ id: 'bench', name: 'Press de banca', aliases: [], recordCount: 2 }]);
    await expect(repository.setMuscleGroup('u', 'bench', 'Pecho')).rejects.toThrow(DomainError);
    await expect(repository.setMuscleGroup('u', 'bench', 'Pecho')).rejects.toThrow('migración 047');
  });

  it('accepts only the listed groups, or none', () => {
    for (const muscleGroup of ['Pecho', 'Espalda', 'Hombros', 'Bíceps', 'Tríceps', 'Piernas', 'Glúteos', 'Core', 'Otro', null]) {
      expect(muscleGroupSchema.safeParse({ muscleGroup }).success).toBe(true);
    }
    for (const body of [{ muscleGroup: 'Cuello' }, {}]) expect(muscleGroupSchema.safeParse(body).success).toBe(false);
  });
});

// Merging deletes the source exercise, so its group has to move first.
function mergePool(hasColumn: boolean) {
  const statements: string[] = [];
  const connection = {
    beginTransaction: async () => {}, commit: async () => {}, rollback: async () => {}, release: () => {},
    query: async (sql: string): Promise<any> => { statements.push(sql); return [sql.startsWith('SELECT') ? [{ id: 'a' }, { id: 'b' }] : { affectedRows: 1 }]; },
  };
  const pool = { query: async () => [hasColumn ? [{}] : []], getConnection: async () => connection };
  return { repository: new MysqlExerciseCatalogRepository(pool as any), statements };
}

describe('exercise catalog merge', () => {
  it('keeps the group of the kept exercise, or takes the merged one when it has none', async () => {
    const { repository, statements } = mergePool(true);
    await repository.merge('u', 'a', 'b');
    const carry = statements.findIndex((sql) => sql.includes('COALESCE(target.muscle_group, source.muscle_group)'));
    expect(carry).toBeGreaterThan(-1);
    expect(carry).toBeLessThan(statements.findIndex((sql) => sql.startsWith('DELETE')));
  });

  it('merges as before without the column', async () => {
    const { repository, statements } = mergePool(false);
    await repository.merge('u', 'a', 'b');
    expect(statements.some((sql) => sql.includes('muscle_group'))).toBe(false);
    expect(statements.some((sql) => sql.startsWith('DELETE'))).toBe(true);
  });
});
