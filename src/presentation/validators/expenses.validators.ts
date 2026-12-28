import { z } from 'zod';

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

export const createFixedMonthlyExpenseSchema = z.object({
  name: z.string().trim().min(1).max(150),
  amount: z.number().positive(),
  dayOfMonth: z.number().int().min(1).max(31),
  description: z.string().trim().max(280).nullable().optional(),
});

export const updateFixedMonthlyExpenseSchema = z.object({
  name: z.string().trim().min(1).max(150).optional(),
  amount: z.number().positive().optional(),
  dayOfMonth: z.number().int().min(1).max(31).nullable().optional(),
  description: z.string().trim().max(280).nullable().optional(),
});
