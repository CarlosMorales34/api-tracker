import { NotFoundError } from '../../../domain/errors/domain.error';
import { ActivityCategoryRepository } from '../../../domain/repositories/activity-category.repository';
import { ActivityGoalRepository } from '../../../domain/repositories/activity-goal.repository';
import { ActivityRepository } from '../../../domain/repositories/activity.repository';

export class PutActivityGoalUseCase {
  constructor(
    private readonly activityRepository: ActivityRepository,
    private readonly activityCategoryRepository: ActivityCategoryRepository,
    private readonly activityGoalRepository: ActivityGoalRepository,
  ) {}

  // weeklyHours null removes the goal.
  async execute(userId: string, activityId: string, weeklyHours: number | null, restDays: number[]): Promise<void> {
    const activity = await this.activityRepository.findById(activityId);
    const category = activity && (await this.activityCategoryRepository.findById(activity.categoryId));
    if (!category || category.userId !== userId) {
      throw new NotFoundError('Activity', activityId);
    }

    if (weeklyHours === null) {
      await this.activityGoalRepository.deleteByActivityId(activityId);
      return;
    }
    const days = [...new Set(restDays)].sort((a, b) => a - b);
    await this.activityGoalRepository.save({ activityId, weeklyHours, restDays: days });
  }
}
