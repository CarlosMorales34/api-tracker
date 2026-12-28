import { z } from 'zod';

const occurrence = {
  expenseId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD'),
};

export const payScheduledSchema = z.object({
  ...occurrence,
  amount: z.number().positive().optional(),
  skip: z.boolean().optional(),
});

export const correctScheduledPaymentSchema = z.object({ ...occurrence, amount: z.number().positive() });

export const undoScheduledPaymentSchema = z.object(occurrence);
