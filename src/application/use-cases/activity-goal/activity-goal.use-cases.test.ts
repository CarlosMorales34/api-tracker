import { describe, expect, it, vi } from 'vitest';
import { MysqlActivityGoalRepository } from '../../../infrastructure/database/mysql/repositories/mysql-activity-goal.repository';
import { ListActivityGoalsUseCase } from './list-activity-goals.use-case';
import { PutActivityGoalUseCase } from './put-activity-goal.use-case';

function put(ownerId: string) {
  const goals = { save: vi.fn(), deleteByActivityId: vi.fn() };
  const args = [
    { findById: async () => ({ categoryId: 'c1' }) },
    { findById: async () => ({ userId: ownerId }) },
    goals,
  ] as unknown as ConstructorParameters<typeof PutActivityGoalUseCase>;
  return { goals, useCase: new PutActivityGoalUseCase(...args) };
}

describe('activity goals', () => {
  it('saves a goal with unique sorted rest days', async () => {
    const { goals, useCase } = put('u1');
    await useCase.execute('u1', 'a1', 10, [6, 0, 6]);
    expect(goals.save).toHaveBeenCalledWith({ activityId: 'a1', weeklyHours: 10, restDays: [0, 6] });
  });

  it('removes the goal when weeklyHours is null', async () => {
    const { goals, useCase } = put('u1');
    await useCase.execute('u1', 'a1', null, []);
    expect(goals.deleteByActivityId).toHaveBeenCalledWith('a1');
  });

  it('refuses another user\'s activity', async () => {
    const { goals, useCase } = put('someone-else');
    await expect(useCase.execute('u1', 'a1', 10, [])).rejects.toThrow('was not found');
    expect(goals.save).not.toHaveBeenCalled();
  });

  it('reports goals as unavailable, not as an error, before migration 039', async () => {
    const pool = { query: async () => Promise.reject(Object.assign(new Error('no table'), { code: 'ER_NO_SUCH_TABLE' })) };
    const useCase = new ListActivityGoalsUseCase(new MysqlActivityGoalRepository(pool as never));
    await expect(useCase.execute('u1')).resolves.toEqual({ available: false, goals: [] });
  });
});
