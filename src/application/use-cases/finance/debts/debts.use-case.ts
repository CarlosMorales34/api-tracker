import { randomUUID } from 'node:crypto';
import { Debt, DebtRecord } from '../../../../domain/entities/debt.entity';
import { FinanceDebtRepository } from '../../../../domain/repositories/finance-debt.repository';
import { DomainError, NotFoundError } from '../../../../domain/errors/domain.error';
import { toCents } from '../../../../shared/utils/finance-calculations';

export interface DebtInput {
  name: string;
  amount: number;
  annualRate?: number | null;
  monthlyPayment?: number | null;
}

export interface DebtView {
  id: string;
  name: string;
  amount: number;
  annualRate: number | null;
  monthlyPayment: number | null;
  // Everything paid, interest included.
  paid: number;
  remaining: number;
  // Newest first.
  records: Pick<DebtRecord, 'id' | 'date' | 'amount' | 'interestAmount'>[];
}

export interface DebtList {
  available: boolean;
  debts: DebtView[];
  totalRemaining: number;
}

export class DebtsUseCase {
  constructor(private readonly repository: FinanceDebtRepository) {}

  async list(userId: string): Promise<DebtList> {
    if (!(await this.repository.isAvailable())) return { available: false, debts: [], totalRemaining: 0 };

    const [debts, records] = await Promise.all([this.repository.findDebts(userId), this.repository.findRecords(userId)]);
    let totalCents = 0;
    const views = debts.map((debt) => {
      const own = records
        .filter((record) => record.debtId === debt.id)
        .sort((a, b) => b.date.localeCompare(a.date));
      const paidCents = own.reduce((total, record) => total + toCents(record.amount), 0);
      // Only the capital lowers the debt: the interest was paid on top of it.
      const interestCents = own.reduce((total, record) => total + toCents(record.interestAmount), 0);
      const remainingCents = Math.max(0, toCents(debt.amount) - (paidCents - interestCents));
      totalCents += remainingCents;
      return {
        id: debt.id,
        name: debt.name,
        amount: debt.amount,
        annualRate: debt.annualRate,
        monthlyPayment: debt.monthlyPayment,
        paid: paidCents / 100,
        remaining: remainingCents / 100,
        records: own.map(({ id, date, amount, interestAmount }) => ({ id, date, amount, interestAmount })),
      };
    });

    return { available: true, debts: views, totalRemaining: totalCents / 100 };
  }

  async create(userId: string, input: DebtInput): Promise<Debt> {
    const debt = valid({
      id: randomUUID(),
      userId,
      name: input.name,
      amount: input.amount,
      annualRate: input.annualRate ?? null,
      monthlyPayment: input.monthlyPayment ?? null,
    });
    await this.repository.saveDebt(debt);
    return debt;
  }

  async update(userId: string, id: string, changes: Partial<DebtInput>): Promise<Debt> {
    const current = await this.repository.findDebt(userId, id);
    if (!current) throw new NotFoundError('Debt', id);
    const debt = valid({ ...current, ...changes });
    await this.repository.saveDebt(debt);
    return debt;
  }

  async delete(userId: string, id: string): Promise<void> {
    if (!(await this.repository.findDebt(userId, id))) throw new NotFoundError('Debt', id);
    await this.repository.deleteDebt(userId, id);
  }
}

function valid(debt: Debt): Debt {
  const name = debt.name.trim();
  if (!name) throw new DomainError('La deuda necesita un nombre');
  if (!Number.isFinite(debt.amount) || debt.amount < 0) throw new DomainError('El monto de la deuda no puede ser negativo');
  return { ...debt, name };
}
