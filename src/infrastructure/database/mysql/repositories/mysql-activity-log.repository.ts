import { DomainError } from '../../../../domain/errors/domain.error';
import { randomUUID } from 'node:crypto';
import { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise';
import { ActivityLog, ActivityLogDetail } from '../../../../domain/entities/activity-log.entity';
import { ActivityLogRepository, ActivityLogTime, ManualActivityTimeEntry } from '../../../../domain/repositories/activity-log.repository';
import { durationHours } from '../../../../shared/utils/analytics-calculations';

interface ActivityLogRow extends RowDataPacket {
  id: string;
  activity_id: string;
  log_date: string | Date;
  hours: number;
  note: string | null;
}

interface ActivityLogDetailRow extends RowDataPacket {
  activity_id: string;
  activity_name: string;
  category_id: string;
  category_name: string;
  category_color: string;
  log_date: string | Date;
  hours: number;
}

interface ActivityLogTimeRow extends RowDataPacket {
  activity_id: string;
  start_time: string;
  end_time: string;
  source: 'manual' | 'routine';
  routine_name: string | null;
}

interface ActivityLogIdRow extends RowDataPacket {
  id: string;
}

interface ManualActivityTimeRow extends RowDataPacket {
  activity_id: string;
  activity_name: string;
  category_id: string;
  log_date: string | Date;
  start_time: string;
  end_time: string;
}

function dateOnly(value: string | Date): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : value.slice(0, 10);
}

export class MysqlActivityLogRepository implements ActivityLogRepository {
  constructor(private readonly pool: Pool) {}

  async findManualTimesByUserAndDateRange(userId: string, from: string, to: string): Promise<ManualActivityTimeEntry[]> {
    const [rows] = await this.pool.query<ManualActivityTimeRow[]>(
      `SELECT a.id AS activity_id, a.name AS activity_name, ac.id AS category_id,
              al.log_date AS log_date, alt.start_time AS start_time, alt.end_time AS end_time
       FROM activity_log_times alt
       INNER JOIN activity_logs al ON al.id = alt.activity_log_id
       INNER JOIN activities a ON a.id = al.activity_id
       INNER JOIN activity_categories ac ON ac.id = a.category_id
       WHERE ac.user_id = ? AND al.log_date BETWEEN ? AND ? AND alt.source = 'manual'
       ORDER BY al.log_date ASC, alt.sort_order ASC`,
      [userId, from, to],
    );
    return rows.map((row) => ({
      activityId: row.activity_id,
      activityName: row.activity_name,
      categoryId: row.category_id,
      logDate: dateOnly(row.log_date),
      startTime: row.start_time.slice(0, 5),
      endTime: row.end_time.slice(0, 5),
    }));
  }

  async findByUserAndDateRange(userId: string, from: string, to: string): Promise<ActivityLog[]> {
    const [rows] = await this.pool.query<ActivityLogRow[]>(
      `SELECT al.id, al.activity_id, al.log_date, al.hours, al.note
       FROM activity_logs al
       INNER JOIN activities a ON a.id = al.activity_id
       INNER JOIN activity_categories ac ON ac.id = a.category_id
       WHERE ac.user_id = ? AND al.log_date BETWEEN ? AND ?
       ORDER BY al.log_date ASC`,
      [userId, from, to],
    );
    return rows.map((row) => ({
      id: row.id,
      activityId: row.activity_id,
      logDate: dateOnly(row.log_date),
      hours: row.hours,
      note: row.note,
    }));
  }

  async findLoggedDates(userId: string, upTo: string): Promise<string[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      `SELECT DISTINCT al.log_date AS log_date
       FROM activity_logs al
       INNER JOIN activities a ON a.id = al.activity_id
       INNER JOIN activity_categories ac ON ac.id = a.category_id
       WHERE ac.user_id = ? AND al.log_date <= ?`,
      [userId, upTo],
    );
    return rows.map((row) => dateOnly(row.log_date));
  }

  async findDetailedByUserAndDateRange(userId: string, from: string, to: string): Promise<ActivityLogDetail[]> {
    const [rows] = await this.pool.query<ActivityLogDetailRow[]>(
      `SELECT
         a.id AS activity_id, a.name AS activity_name,
         ac.id AS category_id, ac.name AS category_name, ac.color AS category_color,
         al.log_date, al.hours
       FROM activity_logs al
       INNER JOIN activities a ON a.id = al.activity_id
       INNER JOIN activity_categories ac ON ac.id = a.category_id
       WHERE ac.user_id = ? AND al.log_date BETWEEN ? AND ?
       ORDER BY al.log_date ASC`,
      [userId, from, to],
    );
    return rows.map((row) => ({
      activityId: row.activity_id,
      activityName: row.activity_name,
      categoryId: row.category_id,
      categoryName: row.category_name,
      categoryColor: row.category_color,
      logDate: dateOnly(row.log_date),
      hours: row.hours,
    }));
  }

  async findHoursByActivityIdsAndDate(activityIds: string[], logDate: string): Promise<Map<string, number>> {
    const byActivity = new Map<string, number>();
    if (activityIds.length === 0) return byActivity;

    interface ActivityHoursRow extends RowDataPacket {
      activity_id: string;
      hours: number;
    }
    const [rows] = await this.pool.query<ActivityHoursRow[]>(
      'SELECT activity_id, hours FROM activity_logs WHERE activity_id IN (?) AND log_date = ?',
      [activityIds, logDate],
    );
    for (const row of rows) {
      byActivity.set(row.activity_id, row.hours);
    }
    return byActivity;
  }

  async findTimesByActivityIdsAndDate(activityIds: string[], logDate: string): Promise<Map<string, ActivityLogTime[]>> {
    const byActivity = new Map<string, ActivityLogTime[]>();
    if (activityIds.length === 0) return byActivity;

    const [rows] = await this.pool.query<ActivityLogTimeRow[]>(
      `SELECT al.activity_id AS activity_id, alt.start_time AS start_time, alt.end_time AS end_time,
              alt.source AS source, fr.name AS routine_name
       FROM activity_logs al
       INNER JOIN activity_log_times alt ON alt.activity_log_id = al.id
       LEFT JOIN fixed_routines fr ON fr.id = alt.source_routine_id
       WHERE al.activity_id IN (?) AND al.log_date = ?
       ORDER BY alt.sort_order ASC`,
      [activityIds, logDate],
    );

    for (const row of rows) {
      const times = byActivity.get(row.activity_id) ?? [];
      times.push({
        start: row.start_time.slice(0, 5),
        end: row.end_time.slice(0, 5),
        source: row.source,
        routineName: row.routine_name,
      });
      byActivity.set(row.activity_id, times);
    }
    return byActivity;
  }

  async sumHoursExcludingRoutines(userId: string, logDate: string, excludeRoutineIds: string[]): Promise<number> {
    interface TimeRow extends RowDataPacket {
      start_time: string;
      end_time: string;
      source_routine_id: string | null;
    }
    const [rows] = await this.pool.query<TimeRow[]>(
      `SELECT alt.start_time AS start_time, alt.end_time AS end_time, alt.source_routine_id AS source_routine_id
       FROM activity_logs al
       INNER JOIN activities a ON a.id = al.activity_id
       INNER JOIN activity_categories ac ON ac.id = a.category_id
       INNER JOIN activity_log_times alt ON alt.activity_log_id = al.id
       WHERE ac.user_id = ? AND al.log_date = ?`,
      [userId, logDate],
    );

    const excludeSet = new Set(excludeRoutineIds);
    const total = rows.reduce((sum, row) => {
      if (row.source_routine_id && excludeSet.has(row.source_routine_id)) return sum;
      return sum + durationHours(String(row.start_time), String(row.end_time), { allowCrossMidnight: true });
    }, 0);
    return Math.round(total * 100) / 100;
  }

  async upsertManualTimes(activityId: string, logDate: string, times: { start: string; end: string }[]): Promise<void> {
    await this.replaceTimes(activityId, logDate, times, { source: 'manual' });
  }

  async syncRoutineTimes(
    activityId: string,
    logDate: string,
    routineId: string,
    times: { start: string; end: string }[],
  ): Promise<void> {
    await this.replaceTimes(activityId, logDate, times, { source: 'routine', routineId });
  }

  // Reemplaza solo el subconjunto de entradas identificado por `scope`
  // (manuales, o las de una rutina puntual) dejando las demás intactas, y
  // recalcula activity_logs.hours como la suma de TODO lo que quede. Todo en una
  // transacción que bloquea la actividad, para que dos guardados seguidos no se
  // pisen.
  private async replaceTimes(
    activityId: string,
    logDate: string,
    times: { start: string; end: string }[],
    scope: { source: 'manual' } | { source: 'routine'; routineId: string },
  ): Promise<void> {
    const connection = await this.pool.getConnection();
    try {
      await connection.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
      await connection.beginTransaction();
      await connection.query('SELECT id FROM activities WHERE id = ? FOR UPDATE', [activityId]);
      await this.writeTimes(connection, activityId, logDate, times, scope);
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  // Adds one manual block to a day, inside the caller's transaction.
  async appendManualTime(
    connection: PoolConnection,
    activityId: string,
    logDate: string,
    time: { start: string; end: string },
  ): Promise<void> {
    await connection.query('SELECT id FROM activities WHERE id = ? FOR UPDATE', [activityId]);
    const [logs] = await connection.query<ActivityLogIdRow[]>(
      'SELECT id FROM activity_logs WHERE activity_id = ? AND log_date = ? LIMIT 1',
      [activityId, logDate],
    );
    let logId = logs[0]?.id;
    let count = 0;
    if (logId) {
      const [rows] = await connection.query<RowDataPacket[]>(
        "SELECT COUNT(*) AS total FROM activity_log_times WHERE activity_log_id = ? AND source = 'manual'",
        [logId],
      );
      count = Number(rows[0]?.total ?? 0);
    } else {
      logId = randomUUID();
      await connection.query('INSERT INTO activity_logs (id, activity_id, log_date, hours) VALUES (?, ?, ?, 0)', [
        logId,
        activityId,
        logDate,
      ]);
    }
    // The schedule editor cannot save more than this.
    if (count >= 8) throw new DomainError('Ese día ya tiene 8 horarios: borra uno antes de detener el cronómetro');
    await connection.query(
      `INSERT INTO activity_log_times (id, activity_log_id, start_time, end_time, sort_order, source, source_routine_id)
       VALUES (?, ?, ?, ?, ?, 'manual', NULL)`,
      [randomUUID(), logId, time.start, time.end, count],
    );
    await this.recomputeHours(connection, logId);
  }

  private async writeTimes(
    connection: PoolConnection,
    activityId: string,
    logDate: string,
    times: { start: string; end: string }[],
    scope: { source: 'manual' } | { source: 'routine'; routineId: string },
  ): Promise<void> {
    const [existingRows] = await connection.query<ActivityLogIdRow[]>(
      'SELECT id FROM activity_logs WHERE activity_id = ? AND log_date = ? LIMIT 1',
      [activityId, logDate],
    );
    let logId = existingRows[0]?.id;

    if (!logId) {
      if (times.length === 0) return;
      logId = randomUUID();
      await connection.query('INSERT INTO activity_logs (id, activity_id, log_date, hours) VALUES (?, ?, ?, 0)', [
        logId,
        activityId,
        logDate,
      ]);
    } else if (scope.source === 'manual') {
      await connection.query("DELETE FROM activity_log_times WHERE activity_log_id = ? AND source = 'manual'", [logId]);
    } else {
      await connection.query(
        "DELETE FROM activity_log_times WHERE activity_log_id = ? AND source = 'routine' AND source_routine_id = ?",
        [logId, scope.routineId],
      );
    }

    for (let index = 0; index < times.length; index += 1) {
      const time = times[index]!;
      await connection.query(
        `INSERT INTO activity_log_times (id, activity_log_id, start_time, end_time, sort_order, source, source_routine_id)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [randomUUID(), logId, time.start, time.end, index, scope.source, scope.source === 'routine' ? scope.routineId : null],
      );
    }

    await this.recomputeHours(connection, logId);
  }

  // Suma la duración de todas las entradas restantes (manuales + de rutina)
  // y la persiste en activity_logs.hours -- todo lo que ya lee ese campo
  // (Registro Semanal, dashboard, Home) sigue funcionando sin cambios. Si no
  // queda ninguna entrada, borra el activity_log entero.
  private async recomputeHours(connection: PoolConnection, logId: string): Promise<void> {
    const [rows] = await connection.query<RowDataPacket[]>(
      'SELECT start_time, end_time FROM activity_log_times WHERE activity_log_id = ?',
      [logId],
    );

    if (rows.length === 0) {
      await connection.query('DELETE FROM activity_logs WHERE id = ?', [logId]);
      return;
    }

    const totalHours =
      Math.round(
        rows.reduce(
          (sum, row) => sum + durationHours(String(row.start_time), String(row.end_time), { allowCrossMidnight: true }),
          0,
        ) * 100,
      ) / 100;

    await connection.query('UPDATE activity_logs SET hours = ? WHERE id = ?', [totalHours, logId]);
  }
}
