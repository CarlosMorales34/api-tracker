import { randomUUID } from 'node:crypto';
import { DebtRecord } from '../../../../domain/entities/debt.entity';
import { FinanceDebtRepository } from '../../../../domain/repositories/finance-debt.repository';
import { DomainError, NotFoundError } from '../../../../domain/errors/domain.error';

export interface DebtRecordInput {
  date: string;
  amount: number;
  interestAmount?: number;
}

export class DebtRecordsUseCase {
  constructor(private readonly repository: FinanceDebtRepository) {}

  async create(userId: string, debtId: string, input: DebtRecordInput): Promise<DebtRecord> {
    if (!(await this.repository.findDebt(userId, debtId))) throw new NotFoundError('Debt', debtId);
    const record = valid({
      id: randomUUID(),
      userId,
      debtId,
      date: input.date,
      amount: input.amount,
      interestAmount: input.interestAmount ?? 0,
    });
    await this.repository.saveRecord(record);
    return record;
  }

  async update(userId: string, id: string, changes: Partial<DebtRecordInput>): Promise<DebtRecord> {
    const current = await this.repository.findRecord(userId, id);
    if (!current) throw new NotFoundError('DebtPayment', id);
    const record = valid({ ...current, ...changes });
    await this.repository.saveRecord(record);
    return record;
  }

  async delete(userId: string, id: string): Promise<void> {
    if (!(await this.repository.findRecord(userId, id))) throw new NotFoundError('DebtPayment', id);
    await this.repository.deleteRecord(userId, id);
  }
}

function valid(record: DebtRecord): DebtRecord {
  if (!Number.isFinite(record.amount) || record.amount <= 0) throw new DomainError('El abono debe ser un monto positivo');
  if (!Number.isFinite(record.interestAmount) || record.interestAmount < 0 || record.interestAmount > record.amount) {
    throw new DomainError('El interés debe ser un monto entre 0 y el total del abono');
  }
  return record;
}
