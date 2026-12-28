import { z } from 'zod';

export const createCreditCardSchema = z.object({
  name: z.string().trim().min(1).max(150),
  creditLimit: z.number().positive(),
  dueDay: z.number().int().min(1).max(31),
  cutOffDay: z.number().int().min(1).max(31).nullable().optional(),
  amountOwed: z.number().min(0).optional(),
});

export const updateCreditCardSchema = z.object({
  name: z.string().trim().min(1).max(150).optional(),
  creditLimit: z.number().positive().optional(),
  dueDay: z.number().int().min(1).max(31).optional(),
  cutOffDay: z.number().int().min(1).max(31).nullable().optional(),
  amountOwed: z.number().min(0).optional(),
  reason: z.string().trim().max(280).nullable().optional(),
});

export const createCardInstallmentSchema = z
  .object({
    name: z.string().trim().min(1).max(150),
    totalAmount: z
      .number()
      .positive()
      .max(9999999999)
      .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6, 'At most two decimals'),
    months: z.number().int().min(2).max(60),
    purchaseDate: z.string().date(),
    paidInstallments: z.number().int().min(0).default(0),
    alreadyInBalance: z.boolean().default(false),
  })
  .refine((value) => value.paidInstallments < value.months, {
    path: ['paidInstallments'],
    message: 'Must be lower than months',
  });

export const payCardInstallmentSchema = z.object({
  number: z.number().int().min(1),
  adjustBalances: z.boolean().default(true),
});
