import { randomUUID } from 'node:crypto';
import { Pool, RowDataPacket } from 'mysql2/promise';
import { ManualRoutineTimeEntry, RoutineLogRepository, RoutineLogTime } from '../../../../domain/repositories/routine-log.repository';

interface RoutineLogTimeRow extends RowDataPacket {
  routine_id: string;
  start_time: string;
  end_time: string | null;
}

interface RoutineLogIdRow extends RowDataPacket {
  id: string;
}

interface ManualRoutineTimeRow extends RowDataPacket {
  routine_id: string;
  routine_name: string;
  is_sleep: number;
  log_date: string | Date;
  start_time: string;
  end_time: string;
}

function dateOnly(value: string | Date): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : value.slice(0, 10);
}

export class MysqlRoutineLogRepository implements RoutineLogRepository {
  constructor(private readonly pool: Pool) {}

  async findTimesByUserAndDateRange(userId: string, from: string, to: string): Promise<ManualRoutineTimeEntry[]> {
    const [rows] = await this.pool.query<ManualRoutineTimeRow[]>(
      `SELECT fr.id AS routine_id, fr.name AS routine_name, fr.is_sleep AS is_sleep,
              rl.log_date AS log_date, rlt.start_time AS start_time, rlt.end_time AS end_time
       FROM routine_log_times rlt
       INNER JOIN routine_logs rl ON rl.id = rlt.routine_log_id
       INNER JOIN fixed_routines fr ON fr.id = rl.routine_id
       WHERE fr.user_id = ? AND rl.log_date BETWEEN ? AND ? AND rlt.end_time IS NOT NULL
       ORDER BY rl.log_date ASC, rlt.sort_order ASC`,
      [userId, from, to],
    );
    return rows.map((row) => ({
      routineId: row.routine_id,
      routineName: row.routine_name,
      isSleep: Boolean(row.is_sleep),
      logDate: dateOnly(row.log_date),
      startTime: row.start_time.slice(0, 5),
      endTime: row.end_time.slice(0, 5),
    }));
  }

  async findLoggedDates(userId: string, upTo: string): Promise<string[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      `SELECT DISTINCT rl.log_date AS log_date
       FROM routine_logs rl
       INNER JOIN fixed_routines fr ON fr.id = rl.routine_id
       INNER JOIN routine_log_times rlt ON rlt.routine_log_id = rl.id
       WHERE fr.user_id = ? AND rl.log_date <= ?`,
      [userId, upTo],
    );
    return rows.map((row) => dateOnly(row.log_date));
  }

  async findTimesByRoutineAndDate(routineId: string, logDate: string): Promise<RoutineLogTime[]> {
    const result = await this.findTimesByRoutineIdsAndDate([routineId], logDate);
    return result.get(routineId) ?? [];
  }

  async findTimesByRoutineIdsAndDate(routineIds: string[], logDate: string): Promise<Map<string, RoutineLogTime[]>> {
    const byRoutine = new Map<string, RoutineLogTime[]>();
    if (routineIds.length === 0) return byRoutine;

    const [rows] = await this.pool.query<RoutineLogTimeRow[]>(
      `SELECT rl.routine_id AS routine_id, rlt.start_time AS start_time, rlt.end_time AS end_time
       FROM routine_logs rl
       INNER JOIN routine_log_times rlt ON rlt.routine_log_id = rl.id
       WHERE rl.routine_id IN (?) AND rl.log_date = ?
       ORDER BY rlt.sort_order ASC`,
      [routineIds, logDate],
    );

    for (const row of rows) {
      const times = byRoutine.get(row.routine_id) ?? [];
      times.push({ start: row.start_time.slice(0, 5), end: row.end_time ? row.end_time.slice(0, 5) : null });
      byRoutine.set(row.routine_id, times);
    }
    return byRoutine;
  }

  async upsert(routineId: string, logDate: string, times: RoutineLogTime[]): Promise<void> {
    const connection = await this.pool.getConnection();
    try {
      // Sin gap locks, y con la rutina bloqueada: dos guardados seguidos (salir
      // del campo inicio y luego del de fin) corren uno tras otro.
      await connection.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
      await connection.beginTransaction();
      await connection.query('SELECT id FROM fixed_routines WHERE id = ? FOR UPDATE', [routineId]);

      if (times.length === 0) {
        await connection.query('DELETE FROM routine_logs WHERE routine_id = ? AND log_date = ?', [routineId, logDate]);
      } else {
        const [existingRows] = await connection.query<RoutineLogIdRow[]>(
          'SELECT id FROM routine_logs WHERE routine_id = ? AND log_date = ? LIMIT 1',
          [routineId, logDate],
        );
        let logId = existingRows[0]?.id;

        if (!logId) {
          logId = randomUUID();
          await connection.query('INSERT INTO routine_logs (id, routine_id, log_date) VALUES (?, ?, ?)', [
            logId,
            routineId,
            logDate,
          ]);
        } else {
          await connection.query('DELETE FROM routine_log_times WHERE routine_log_id = ?', [logId]);
        }

        for (let index = 0; index < times.length; index += 1) {
          const time = times[index]!;
          await connection.query(
            'INSERT INTO routine_log_times (id, routine_log_id, start_time, end_time, sort_order) VALUES (?, ?, ?, ?, ?)',
            [randomUUID(), logId, time.start, time.end, index],
          );
        }
      }
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }
}
