import { z } from 'zod';

export const createActivitySchema = z.object({
  categoryId: z.string().uuid(),
  name: z.string().trim().min(1).max(150),
});

export const reorderActivitiesSchema = z.object({
  categoryId: z.string().uuid(),
  orderedIds: z.array(z.string().uuid()).min(1),
});

export const putActivityGoalSchema = z.object({
  // null removes the goal.
  weeklyHours: z.number().positive().max(168).nullable(),
  // At least one day of the week must remain active.
  restDays: z.array(z.number().int().min(0).max(6)).max(6),
});

export const putDailyFeedbackSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD'),
  note: z.string().max(5000),
});
