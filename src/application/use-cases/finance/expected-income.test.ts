import { describe, expect, it } from 'vitest';
import { IncomeRecord } from '../../../domain/repositories/finance-income-confirmation.repository';
import { deriveExpectedIncome, incomeSeriesKey } from './expected-income';

let sequence = 0;
function record(overrides: Partial<IncomeRecord>): IncomeRecord {
  return {
    name: 'Sueldo',
    amount: 14000,
    currency: 'MXN',
    recurrence: 'semimonthly',
    weekStartDate: '2026-12-12',
    confirmedDate: null,
    createdAt: ++sequence,
    ...overrides,
  };
}

describe('deriveExpectedIncome', () => {
  it('many records of the same income are one series, not one each', () => {
    const records = [
      record({ weekStartDate: '2026-11-14' }),
      record({ weekStartDate: '2026-11-28', name: ' sueldo ' }),
      record({ weekStartDate: '2026-12-12' }),
    ];

    const result = deriveExpectedIncome(records, [], '2026-12-31');

    expect(result.pending).toHaveLength(1);
    expect(result.pending[0]).toMatchObject({ seriesKey: 'sueldo', date: '2026-12-31', amount: 14000, laterPending: 0 });
    expect(result.next).toMatchObject({ date: '2027-01-15' });
  });

  it('nothing is pending before the date gets close; it is only the next income', () => {
    const result = deriveExpectedIncome([record({})], [], '2026-12-24');

    expect(result.pending).toEqual([]);
    expect(result.next).toMatchObject({ date: '2026-12-31' });
  });

  it('can be confirmed up to 3 days early (pay day on a weekend)', () => {
    const result = deriveExpectedIncome([record({})], [], '2026-12-28');

    expect(result.pending.map((p) => p.date)).toEqual(['2026-12-31']);
    expect(result.next).toMatchObject({ date: '2026-12-31' });
  });

  it('a confirmed occurrence is neither pending nor next', () => {
    const records = [record({}), record({ weekStartDate: '2026-12-26', confirmedDate: '2026-12-31' })];

    const result = deriveExpectedIncome(records, [{ seriesKey: 'sueldo', date: '2026-12-31' }], '2026-12-31');

    expect(result.pending).toEqual([]);
    expect(result.next).toMatchObject({ date: '2027-01-15' });
  });

  it('offers only the oldest pending occurrence of a series and counts the rest', () => {
    const result = deriveExpectedIncome([record({ recurrence: 'monthly', weekStartDate: '2026-10-19' })], [], '2026-12-24');

    expect(result.pending).toEqual([expect.objectContaining({ date: '2026-11-19', laterPending: 1 })]);
  });

  it('a series not recorded for more than 75 days is not expected any more', () => {
    const result = deriveExpectedIncome([record({ recurrence: 'weekly', weekStartDate: '2026-07-25' })], [], '2026-12-24');

    expect(result).toMatchObject({ pending: [], next: null });
  });

  it('a one-off with the same name never stops, replaces or changes the series', () => {
    const records = [
      record({ weekStartDate: '2026-12-12' }),
      record({ weekStartDate: '2026-12-19', amount: 1500, recurrence: 'unique' }),
    ];

    const result = deriveExpectedIncome(records, [], '2026-12-24');

    expect(result.next).toMatchObject({ date: '2026-12-31', amount: 14000, recurrence: 'semimonthly' });
  });

  it('a yearly income alone never defines the next income', () => {
    const yearly = record({ name: 'Aguinaldo', recurrence: 'yearly', weekStartDate: '2026-12-12' });

    expect(deriveExpectedIncome([yearly], [], '2027-06-01').next).toBeNull();
  });

  it('a yearly income can still be the next one when a shorter one is expected', () => {
    const records = [
      record({ name: 'Aguinaldo', recurrence: 'yearly', weekStartDate: '2026-12-12' }),
      record({ recurrence: 'monthly', weekStartDate: '2027-11-20' }),
    ];

    expect(deriveExpectedIncome(records, [], '2027-12-01').next).toMatchObject({ name: 'Aguinaldo', date: '2027-12-12' });
  });

  it('normalizes the series key', () => {
    expect(incomeSeriesKey('  Nómina   Extra ')).toBe('nomina extra');
  });

  it('"no llegó" skips that occurrence only', () => {
    const result = deriveExpectedIncome([record({})], [], '2026-12-31', [
      { seriesKey: 'sueldo', date: '2026-12-31', scope: 'occurrence', createdAt: 100 },
    ]);

    expect(result.pending).toEqual([]);
    expect(result.next).toMatchObject({ date: '2027-01-15' });
  });

  it('"ya no lo espero" stops the whole series and its currency', () => {
    const result = deriveExpectedIncome([record({ createdAt: 1 })], [], '2026-12-31', [
      { seriesKey: 'sueldo', date: '2026-12-31', scope: 'series', createdAt: 100 },
    ]);

    expect(result).toEqual({ pending: [], next: null, currencies: [], upcoming: [], lastPayDay: null });
  });

  it('a dismissed series comes back when the income is recorded again', () => {
    const records = [record({ createdAt: 1 }), record({ weekStartDate: '2026-12-26', createdAt: 200 })];

    const result = deriveExpectedIncome(records, [], '2026-12-31', [
      { seriesKey: 'sueldo', date: '2026-12-31', scope: 'series', createdAt: 100 },
    ]);

    expect(result.next).toMatchObject({ date: '2027-01-15' });
  });
});
