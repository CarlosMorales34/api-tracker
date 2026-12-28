import { ActivityGoal } from '../entities/activity-goal.entity';

export interface ActivityGoalRepository {
  // null means goals cannot be stored yet (migration 039 has not run).
  findByUserId(userId: string): Promise<ActivityGoal[] | null>;
  save(goal: ActivityGoal): Promise<void>;
  deleteByActivityId(activityId: string): Promise<void>;
}
