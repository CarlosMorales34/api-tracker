import { beforeEach, describe, expect, it } from 'vitest';
import { Debt, DebtRecord } from '../../../../domain/entities/debt.entity';
import { FinanceDebtRepository } from '../../../../domain/repositories/finance-debt.repository';
import { DomainError, NotFoundError } from '../../../../domain/errors/domain.error';
import { DebtRecordsUseCase } from './debt-records.use-case';
import { DebtsUseCase } from './debts.use-case';

class FakeRepository implements FinanceDebtRepository {
  debts: Debt[] = [];
  records: DebtRecord[] = [];
  available = true;

  async isAvailable() {
    return this.available;
  }
  async findDebts(userId: string) {
    return this.debts.filter((debt) => debt.userId === userId);
  }
  async findDebt(userId: string, id: string) {
    return this.debts.find((debt) => debt.userId === userId && debt.id === id) ?? null;
  }
  async saveDebt(debt: Debt) {
    this.debts = [...this.debts.filter((other) => other.id !== debt.id), debt];
  }
  async deleteDebt(userId: string, id: string) {
    this.debts = this.debts.filter((debt) => !(debt.userId === userId && debt.id === id));
    this.records = this.records.filter((record) => record.debtId !== id);
  }
  async findRecords(userId: string) {
    return this.records.filter((record) => record.userId === userId);
  }
  async findRecord(userId: string, id: string) {
    return this.records.find((record) => record.userId === userId && record.id === id) ?? null;
  }
  async saveRecord(record: DebtRecord) {
    this.records = [...this.records.filter((other) => other.id !== record.id), record];
  }
  async deleteRecord(userId: string, id: string) {
    this.records = this.records.filter((record) => !(record.userId === userId && record.id === id));
  }
}

let repository: FakeRepository;
let debts: DebtsUseCase;
let records: DebtRecordsUseCase;

beforeEach(() => {
  repository = new FakeRepository();
  debts = new DebtsUseCase(repository);
  records = new DebtRecordsUseCase(repository);
});

describe('debt control', () => {
  it('keeps several debts, each with its own balance, and adds them up', async () => {
    const car = await debts.create('u1', { name: 'Auto', amount: 1000 });
    await debts.create('u1', { name: 'Préstamo', amount: 500.1, annualRate: 24, monthlyPayment: 100 });
    await records.create('u1', car.id, { date: '2026-12-01', amount: 300.2, interestAmount: 50 });

    const list = await debts.list('u1');

    expect(list.available).toBe(true);
    expect(list.debts.map((debt) => [debt.name, debt.paid, debt.remaining])).toEqual([
      ['Auto', 300.2, 749.8],
      ['Préstamo', 0, 500.1],
    ]);
    expect(list.debts[1]).toMatchObject({ annualRate: 24, monthlyPayment: 100 });
    expect(list.totalRemaining).toBe(1249.9);
  });

  it('never owes less than zero', async () => {
    const debt = await debts.create('u1', { name: 'Auto', amount: 100 });
    await records.create('u1', debt.id, { date: '2026-12-01', amount: 150 });

    expect((await debts.list('u1')).totalRemaining).toBe(0);
  });

  it('lets the date of a payment change without touching anything else', async () => {
    const debt = await debts.create('u1', { name: 'Auto', amount: 1000 });
    const record = await records.create('u1', debt.id, { date: '2026-12-20', amount: 200, interestAmount: 10 });

    await records.update('u1', record.id, { date: '2026-11-03' });

    expect(repository.records).toEqual([{ ...record, date: '2026-11-03' }]);
  });

  it('lists the newest payment first', async () => {
    const debt = await debts.create('u1', { name: 'Auto', amount: 1000 });
    await records.create('u1', debt.id, { date: '2026-10-01', amount: 1 });
    await records.create('u1', debt.id, { date: '2026-12-01', amount: 2 });

    const [first] = (await debts.list('u1')).debts;

    expect(first!.records.map((record) => record.date)).toEqual(['2026-12-01', '2026-10-01']);
  });

  it('renames a debt, changes its amount and clears an optional figure', async () => {
    const debt = await debts.create('u1', { name: 'Deuda general', amount: 1000, annualRate: 30 });

    await debts.update('u1', debt.id, { name: 'Tienda', amount: 800, annualRate: null });

    expect(repository.debts[0]).toMatchObject({ name: 'Tienda', amount: 800, annualRate: null });
  });

  it('removes a debt together with its payments', async () => {
    const debt = await debts.create('u1', { name: 'Auto', amount: 1000 });
    await records.create('u1', debt.id, { date: '2026-12-01', amount: 1 });

    await debts.delete('u1', debt.id);

    expect(repository.debts).toEqual([]);
    expect(repository.records).toEqual([]);
  });

  it('does not reach the debts or payments of another user', async () => {
    const debt = await debts.create('u1', { name: 'Auto', amount: 1000 });
    const record = await records.create('u1', debt.id, { date: '2026-12-01', amount: 1 });

    await expect(debts.update('u2', debt.id, { name: 'x' })).rejects.toThrow(NotFoundError);
    await expect(debts.delete('u2', debt.id)).rejects.toThrow(NotFoundError);
    await expect(records.create('u2', debt.id, { date: '2026-12-01', amount: 1 })).rejects.toThrow(NotFoundError);
    await expect(records.update('u2', record.id, { amount: 5 })).rejects.toThrow(NotFoundError);
    await expect(records.delete('u2', record.id)).rejects.toThrow(NotFoundError);
  });

  it('refuses an interest larger than the payment, also when editing', async () => {
    const debt = await debts.create('u1', { name: 'Auto', amount: 1000 });

    await expect(records.create('u1', debt.id, { date: '2026-12-01', amount: 10, interestAmount: 11 })).rejects.toThrow(DomainError);
    const record = await records.create('u1', debt.id, { date: '2026-12-01', amount: 10, interestAmount: 5 });
    await expect(records.update('u1', record.id, { amount: 4 })).rejects.toThrow(DomainError);
    expect(repository.records).toEqual([record]);
  });

  it('says it is not available until the tables exist', async () => {
    repository.available = false;

    expect(await debts.list('u1')).toEqual({ available: false, debts: [], totalRemaining: 0 });
  });
});
