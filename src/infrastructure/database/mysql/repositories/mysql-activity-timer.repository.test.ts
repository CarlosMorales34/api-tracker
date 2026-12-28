import { describe, expect, it } from 'vitest';
import { MysqlActivityLogRepository } from './mysql-activity-log.repository';
import { MysqlActivityTimerRepository } from './mysql-activity-timer.repository';

// Stand-in for the pool holding one running timer and the day's blocks.
function fakePool(blocks: { start: string; end: string }[] = []) {
  let timer = true;
  const log: string[] = [];
  const query = async (sql: string, params: any[] = []): Promise<any> => {
    if (sql.startsWith('DELETE FROM activity_timers')) {
      const found = timer;
      timer = false;
      return [{ affectedRows: found ? 1 : 0 }];
    }
    if (sql.startsWith('SELECT id FROM activity_logs')) return [blocks.length ? [{ id: 'log' }] : []];
    if (sql.startsWith('SELECT COUNT(*)')) return [[{ total: blocks.length }]];
    if (sql.startsWith('INSERT INTO activity_log_times')) blocks.push({ start: params[2], end: params[3] });
    if (sql.startsWith('SELECT start_time')) return [blocks.map((b) => ({ start_time: b.start, end_time: b.end }))];
    return [[]];
  };
  const connection = {
    query,
    beginTransaction: async () => {},
    commit: async () => { log.push('commit'); },
    rollback: async () => { log.push('rollback'); },
    release: () => {},
  };
  return { pool: { query, getConnection: async () => connection } as any, blocks, log };
}

const repository = (pool: any) => new MysqlActivityTimerRepository(pool, new MysqlActivityLogRepository(pool));
const timer = { activityId: 'a', date: '2026-12-28', time: '08:00' };
const segments = [{ date: '2026-12-28', start: '08:00', end: '09:00' }];

describe('finishing a timer', () => {
  it('adds the block to the day once, even if asked twice', async () => {
    const db = fakePool([{ start: '06:00', end: '07:00' }]);
    await repository(db.pool).finish('u', timer, segments);
    await repository(db.pool).finish('u', timer, segments);

    expect(db.blocks).toEqual([{ start: '06:00', end: '07:00' }, { start: '08:00', end: '09:00' }]);
  });

  it('keeps everything when the day already has eight blocks', async () => {
    const db = fakePool(Array.from({ length: 8 }, () => ({ start: '01:00', end: '02:00' })));

    await expect(repository(db.pool).finish('u', timer, segments)).rejects.toThrow('8');
    expect(db.blocks).toHaveLength(8);
    expect(db.log).toEqual(['rollback']);
  });
});
