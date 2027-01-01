import { z } from 'zod';

const name = z.string().trim().min(1).max(100);
const amount = z.number().min(0).max(9999999999);
const annualRate = z.number().min(0).max(999).nullable();
const monthlyPayment = z.number().positive().max(99999999).nullable();
const date = z.string().date();
const paymentAmount = z.number().positive().max(99999999);
const interestAmount = z.number().min(0).max(99999999);

export const createDebtSchema = z.object({
  name,
  amount,
  annualRate: annualRate.optional(),
  monthlyPayment: monthlyPayment.optional(),
});

export const updateDebtSchema = createDebtSchema.partial();

export const createDebtRecordSchema = z.object({
  date,
  amount: paymentAmount,
  interestAmount: interestAmount.optional(),
});

export const updateDebtRecordSchema = createDebtRecordSchema.partial();
