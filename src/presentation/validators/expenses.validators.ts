import { z } from 'zod';
import { EXPENSE_FREQUENCIES } from '../../shared/utils/scheduled-expense';

export const createDailyExpenseSchema = z.object({
  name: z.string().trim().min(1).max(150),
  amount: z.number().positive(),
  expenseDate: z.string().date(),
  categoryId: z.string().uuid().nullable().optional(),
});

export const updateDailyExpenseSchema = z.object({
  name: z.string().trim().min(1).max(150).optional(),
  amount: z.number().positive().optional(),
  categoryId: z.string().uuid().nullable().optional(),
});

export const createExpenseCategorySchema = z.object({
  name: z.string().trim().min(1).max(60),
});

export const renameExpenseCategorySchema = createExpenseCategorySchema;

export const spendingByCategoryQuerySchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
});

export const expenseTrendQuerySchema = z.object({
  months: z.coerce.number().int().min(1).max(12).optional(),
});

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');

const scheduleFields = {
  frequency: z.enum(EXPENSE_FREQUENCIES).optional(),
  startDate: dateOnly.nullable().optional(),
  endDate: dateOnly.nullable().optional(),
  chargeMode: z.enum(['auto', 'manual']).optional(),
};

// A monthly one can be given by day; the rest need their first date.
export const createFixedMonthlyExpenseSchema = z.object({
  name: z.string().trim().min(1).max(150),
  amount: z.number().positive(),
  dayOfMonth: z.number().int().min(1).max(31).nullable().optional(),
  description: z.string().trim().max(280).nullable().optional(),
  ...scheduleFields,
  occurrences: z.number().int().min(1).max(360).optional(),
}).refine((value) => value.occurrences === undefined || !value.endDate, {
  message: 'Use endDate or occurrences, not both',
  path: ['occurrences'],
});

export const updateFixedMonthlyExpenseSchema = z.object({
  name: z.string().trim().min(1).max(150).optional(),
  amount: z.number().positive().optional(),
  dayOfMonth: z.number().int().min(1).max(31).nullable().optional(),
  description: z.string().trim().max(280).nullable().optional(),
  ...scheduleFields,
});
