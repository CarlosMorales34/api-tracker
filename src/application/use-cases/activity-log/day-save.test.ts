import { describe, expect, it } from 'vitest';
import { MysqlActivityLogRepository } from '../../../infrastructure/database/mysql/repositories/mysql-activity-log.repository';
import { MysqlRoutineLogRepository } from '../../../infrastructure/database/mysql/repositories/mysql-routine-log.repository';

// Two quick saves of one day (leaving the start field, then the end field) must
// run one after the other: one transaction that first locks the routine or the
// activity, with no gap locks that could deadlock them.
function makePool({ failOn = '' } = {}) {
  const events: string[] = [];
  const query = async (sql: string) => {
    events.push(sql.trim().replace(/\s+/g, ' '));
    if (failOn && sql.includes(failOn)) throw new Error('boom');
    if (sql.includes('SELECT id FROM')) return [[{ id: 'log' }]];
    return [[{ start_time: '09:00:00', end_time: '10:00:00' }]];
  };
  const connection = {
    query,
    beginTransaction: async () => void events.push('BEGIN'),
    commit: async () => void events.push('COMMIT'),
    rollback: async () => void events.push('ROLLBACK'),
    release: () => void events.push('RELEASE'),
  };
  // Nothing may run outside the transaction's connection.
  const pool = { getConnection: async () => connection, query: async () => expect.fail('query outside the transaction') };
  return { pool: pool as any, events };
}

const block = [{ start: '09:00', end: '10:00' }];
const saves = [
  { name: 'routine', parent: 'fixed_routines', run: (pool: any) => new MysqlRoutineLogRepository(pool).upsert('r', '2026-12-01', block) },
  { name: 'cleared routine', parent: 'fixed_routines', run: (pool: any) => new MysqlRoutineLogRepository(pool).upsert('r', '2026-12-01', []) },
  { name: 'activity', parent: 'activities', run: (pool: any) => new MysqlActivityLogRepository(pool).upsertManualTimes('a', '2026-12-01', block) },
  { name: 'linked routine', parent: 'activities', run: (pool: any) => new MysqlActivityLogRepository(pool).syncRoutineTimes('a', '2026-12-01', 'r', block) },
];

describe.each(saves)('saving a $name day', ({ name, parent, run }) => {
  it('locks its owner before touching the day', async () => {
    const { pool, events } = makePool();

    await run(pool);

    expect(events.slice(0, 3)).toEqual([
      'SET TRANSACTION ISOLATION LEVEL READ COMMITTED',
      'BEGIN',
      `SELECT id FROM ${parent} WHERE id = ? FOR UPDATE`,
    ]);
    expect(events.slice(-2)).toEqual(['COMMIT', 'RELEASE']);
  });

  it('keeps the previous times when a write fails', async () => {
    const { pool, events } = makePool({ failOn: name === 'cleared routine' ? 'DELETE FROM' : '_times (id' });

    await expect(run(pool)).rejects.toThrow('boom');
    expect(events.slice(-2)).toEqual(['ROLLBACK', 'RELEASE']);
  });
});
