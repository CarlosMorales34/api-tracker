import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FixedMonthlyExpense } from '../../../domain/entities/fixed-monthly-expense.entity';
import { GetSavingsSummaryUseCase } from './get-savings-summary.use-case';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-03-15T18:00:00Z'));
});
afterEach(() => vi.useRealTimers());

const useCase = () =>
  new GetSavingsSummaryUseCase(
    { sumByUserTypeAndYear: async () => 10000 } as any,
    { sumByUserAndDateRange: async () => 1000 } as any,
    { findAllByUserId: async () => [FixedMonthlyExpense.fromPersistence({ id: 'rent', userId: 'u', name: 'Renta', amount: 500, dayOfMonth: 1, description: null })] } as any,
    { sumInterestByUserAndDateRange: async () => 0 } as any,
    { sumByUserAndDateRange: async (_u: string, from: string) => (from.startsWith('2025') ? 1200 : 0) } as any,
  );

describe('GetSavingsSummaryUseCase.yearFlow', () => {
  it('a past year subtracts what was actually charged, not today\'s fixed total', async () => {
    expect(await useCase().yearFlow('u', 2025)).toEqual({ income: 10000, expense: 2200 });
  });

  it('the current year keeps the fixed total per elapsed month', async () => {
    expect(await useCase().yearFlow('u', 2026)).toEqual({ income: 10000, expense: 2500 });
  });
});
