import { Pool, RowDataPacket } from 'mysql2/promise';
import { ActivityGoal } from '../../../../domain/entities/activity-goal.entity';
import { DomainError } from '../../../../domain/errors/domain.error';
import { ActivityGoalRepository } from '../../../../domain/repositories/activity-goal.repository';

interface ActivityGoalRow extends RowDataPacket {
  activity_id: string;
  weekly_hours: number | string;
  rest_days: string;
}

function isMissingTable(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === 'ER_NO_SUCH_TABLE';
}

export class MysqlActivityGoalRepository implements ActivityGoalRepository {
  constructor(private readonly pool: Pool) {}

  async findByUserId(userId: string): Promise<ActivityGoal[] | null> {
    try {
      const [rows] = await this.pool.query<ActivityGoalRow[]>(
        `SELECT g.activity_id, g.weekly_hours, g.rest_days
         FROM activity_goals g
         INNER JOIN activities a ON a.id = g.activity_id
         INNER JOIN activity_categories ac ON ac.id = a.category_id
         WHERE ac.user_id = ?`,
        [userId],
      );
      return rows.map((row) => ({
        activityId: row.activity_id,
        weeklyHours: Number(row.weekly_hours),
        restDays: row.rest_days ? row.rest_days.split(',').map(Number) : [],
      }));
    } catch (error) {
      if (isMissingTable(error)) return null;
      throw error;
    }
  }

  async save(goal: ActivityGoal): Promise<void> {
    await this.run(
      `INSERT INTO activity_goals (activity_id, weekly_hours, rest_days) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE weekly_hours = VALUES(weekly_hours), rest_days = VALUES(rest_days)`,
      [goal.activityId, goal.weeklyHours, goal.restDays.join(',')],
    );
  }

  async deleteByActivityId(activityId: string): Promise<void> {
    await this.run('DELETE FROM activity_goals WHERE activity_id = ?', [activityId]);
  }

  private async run(sql: string, params: unknown[]): Promise<void> {
    try {
      await this.pool.query(sql, params);
    } catch (error) {
      if (isMissingTable(error)) throw new DomainError('Activity goals are not available yet');
      throw error;
    }
  }
}
