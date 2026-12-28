import { describe, expect, it } from 'vitest';
import { Pool } from 'mysql2/promise';
import { MysqlPersonalAnalyticsRepository } from './mysql-personal-analytics.repository';

describe('MysqlPersonalAnalyticsRepository daily activity hours', () => {
  it('reads one total per date of the user, counting manual durations as the category totals do', async () => {
    const statements: { sql: string; params: unknown[] }[] = [];
    const pool = {
      query: async (sql: string, params: unknown[]) => {
        statements.push({ sql, params });
        return [[{ log_date: '2026-12-27', total_hours: '3.50' }]];
      },
    } as unknown as Pool;

    const rows = await new MysqlPersonalAnalyticsRepository(pool).findDailyActivityHours('u', '2026-12-22', '2026-12-28');

    expect(rows).toEqual([{ logDate: '2026-12-27', totalHours: 3.5 }]);
    expect(statements).toHaveLength(1);
    expect(statements[0]!.params).toEqual(['u', '2026-12-22', '2026-12-28']);
    expect(statements[0]!.sql).toMatch(/^\s*SELECT/);
    expect(statements[0]!.sql).toContain('al.hours, 0');
    expect(statements[0]!.sql).toMatch(/GROUP BY al\.log_date/);
  });
});

// Stand-in for the pool of a database with or without migration 047.
function musclePool(hasColumn: boolean, sets: Record<string, unknown>[]) {
  const statements: string[] = [];
  const pool = {
    query: async (sql: string) => {
      statements.push(sql);
      if (sql.startsWith('SHOW COLUMNS')) return [hasColumn ? [{}] : []];
      if (sql.includes('FROM exercise_aliases')) return [[{ normalized_name: 'press de banca', muscle_group: 'Pecho' }]];
      return [sets];
    },
  } as unknown as Pool;
  return { pool, statements };
}

describe('MysqlPersonalAnalyticsRepository muscle sets', () => {
  const row = (name: string, sets: number, exerciseId: string | null, muscleGroup: string | null) =>
    ({ workout_date: '2026-12-27', name, sets, exercise_id: exerciseId, muscle_group: muscleGroup });

  it('takes the group of the catalog exercise, matching names without one by their alias', async () => {
    const db = musclePool(true, [
      row('Sentadilla', 4, 'squat', 'Piernas'),
      row('  Press  de BANCA ', 3, null, null),
      row('Invento', 2, null, null),
    ]);
    const rows = await new MysqlPersonalAnalyticsRepository(db.pool).findMuscleSets('u', '2026-12-22', '2026-12-28');

    expect(rows).toEqual([
      { workoutDate: '2026-12-27', muscleGroup: 'Piernas', sets: 4 },
      { workoutDate: '2026-12-27', muscleGroup: 'Pecho', sets: 3 },
      { workoutDate: '2026-12-27', muscleGroup: null, sets: 2 },
    ]);
    expect(db.statements.every((sql) => /^\s*(SELECT|SHOW)/.test(sql))).toBe(true);
  });

  it('returns null on a database without the column', async () => {
    const db = musclePool(false, []);
    expect(await new MysqlPersonalAnalyticsRepository(db.pool).findMuscleSets('u', '2026-12-22', '2026-12-28')).toBeNull();
    expect(db.statements).toHaveLength(1);
  });
});
