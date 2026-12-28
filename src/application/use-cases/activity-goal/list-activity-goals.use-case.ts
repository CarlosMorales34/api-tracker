import { ActivityGoal } from '../../../domain/entities/activity-goal.entity';
import { ActivityGoalRepository } from '../../../domain/repositories/activity-goal.repository';

export class ListActivityGoalsUseCase {
  constructor(private readonly activityGoalRepository: ActivityGoalRepository) {}

  async execute(userId: string): Promise<{ available: boolean; goals: ActivityGoal[] }> {
    const goals = await this.activityGoalRepository.findByUserId(userId);
    return { available: goals !== null, goals: goals ?? [] };
  }
}
