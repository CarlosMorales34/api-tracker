import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IncomeDismissal, IncomeRecord } from '../../../domain/repositories/finance-income-confirmation.repository';
import { MysqlFinanceIncomeConfirmationRepository } from '../../../infrastructure/database/mysql/repositories/mysql-finance-income-confirmation.repository';
import { DismissExpectedIncomeUseCase } from './dismiss-expected-income.use-case';

const salary: IncomeRecord = {
  name: 'Sueldo',
  amount: 14000,
  currency: 'MXN',
  recurrence: 'semimonthly',
  weekStartDate: '2026-12-12',
  confirmedDate: null,
  createdAt: 1,
};

function setup() {
  const dismissals: IncomeDismissal[] = [];
  const useCase = new DismissExpectedIncomeUseCase({
    isAvailable: async () => true,
    findIncomeRecords: async () => [salary],
    findConfirmedOccurrences: async () => [],
    findDismissals: async () => dismissals,
    dismiss: async (_user: string, seriesKey: string, date: string, scope: IncomeDismissal['scope']) => {
      dismissals.push({ seriesKey, date, scope, createdAt: 2 });
    },
  } as any);
  return { useCase, dismissals };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-31T18:00:00Z'));
});
afterEach(() => vi.useRealTimers());

describe('DismissExpectedIncomeUseCase', () => {
  it.each(['occurrence', 'series'] as const)('dismisses a pending %s once, a retry writes nothing', async (scope) => {
    const { useCase, dismissals } = setup();

    expect(await useCase.execute('u', 'sueldo', '2026-12-31', scope)).toEqual({ alreadyDismissed: false });
    expect(await useCase.execute('u', 'sueldo', '2026-12-31', scope)).toEqual({ alreadyDismissed: true });
    expect(dismissals).toEqual([{ seriesKey: 'sueldo', date: '2026-12-31', scope, createdAt: 2 }]);
  });

  it('can stop a series from its next expected date', async () => {
    const { useCase, dismissals } = setup();

    await useCase.execute('u', 'sueldo', '2027-01-15', 'series');

    expect(dismissals).toHaveLength(1);
  });

  it('rejects something that is neither pending nor next', async () => {
    const { useCase, dismissals } = setup();

    await expect(useCase.execute('u', 'renta', '2026-12-31', 'series')).rejects.toThrow(/ya no está/);
    expect(dismissals).toEqual([]);
  });

  it('says the migration is missing instead of failing with a database error', async () => {
    const repository = new MysqlFinanceIncomeConfirmationRepository({
      query: async () => {
        throw Object.assign(new Error("Table doesn't exist"), { code: 'ER_NO_SUCH_TABLE' });
      },
    } as any);

    expect(await repository.findDismissals('u')).toEqual([]);
    await expect(repository.dismiss('u', 'sueldo', '2026-12-31', 'series')).rejects.toThrow(/migración 043/);
  });
});
