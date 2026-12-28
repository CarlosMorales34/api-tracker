import { Pool, RowDataPacket } from 'mysql2/promise';
import {
  ActivityTimer,
  ActivityTimerRepository,
  TimerSegment,
} from '../../../../domain/repositories/activity-timer.repository';
import { DomainError } from '../../../../domain/errors/domain.error';
import { MysqlActivityLogRepository } from './mysql-activity-log.repository';

export class MysqlActivityTimerRepository implements ActivityTimerRepository {
  // Only a found table is remembered, so running the migration needs no restart.
  private table = false;

  constructor(
    private readonly pool: Pool,
    private readonly activityLogs: MysqlActivityLogRepository,
  ) {}

  async isAvailable(): Promise<boolean> {
    if (!this.table) {
      const [rows] = await this.pool.query<RowDataPacket[]>("SHOW TABLES LIKE 'activity_timers'");
      this.table = rows.length > 0;
    }
    return this.table;
  }

  async findByUser(userId: string): Promise<ActivityTimer | null> {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      "SELECT activity_id, DATE_FORMAT(started_date, '%Y-%m-%d') AS date, TIME_FORMAT(started_time, '%H:%i') AS time FROM activity_timers WHERE user_id = ?",
      [userId],
    );
    const row = rows[0];
    return row ? { activityId: String(row.activity_id), date: String(row.date), time: String(row.time) } : null;
  }

  async create(userId: string, timer: ActivityTimer): Promise<void> {
    try {
      await this.pool.query(
        'INSERT INTO activity_timers (user_id, activity_id, started_date, started_time) VALUES (?, ?, ?, ?)',
        [userId, timer.activityId, timer.date, timer.time],
      );
    } catch (error) {
      // Two starts at once: the primary key keeps only one.
      if ((error as { code?: string }).code === 'ER_DUP_ENTRY') throw new DomainError('Ya hay un cronómetro corriendo');
      throw error;
    }
  }

  async delete(userId: string): Promise<void> {
    await this.pool.query('DELETE FROM activity_timers WHERE user_id = ?', [userId]);
  }

  async finish(userId: string, timer: ActivityTimer, segments: TimerSegment[]): Promise<void> {
    const connection = await this.pool.getConnection();
    try {
      await connection.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
      await connection.beginTransaction();
      const [result] = await connection.query(
        'DELETE FROM activity_timers WHERE user_id = ? AND activity_id = ? AND started_date = ? AND started_time = ?',
        [userId, timer.activityId, timer.date, timer.time],
      );
      // Already stopped by another request: its blocks are written.
      if ((result as { affectedRows: number }).affectedRows > 0) {
        for (const segment of segments) {
          await this.activityLogs.appendManualTime(connection, timer.activityId, segment.date, segment);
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
