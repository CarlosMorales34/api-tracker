import { DomainError, NotFoundError } from '../../../domain/errors/domain.error';
import { FixedMonthlyExpense } from '../../../domain/entities/fixed-monthly-expense.entity';
import { FixedExpenseChargeLedger } from '../../../domain/repositories/fixed-expense-charge.repository';
import { FixedMonthlyExpenseRepository } from '../../../domain/repositories/fixed-monthly-expense.repository';
import { occurrencesBetween, settlesByMonth } from '../../../shared/utils/scheduled-expense';
import { todayDateOnly } from '../../../shared/utils/week';

export interface ScheduledPaymentInput {
  expenseId: string;
  // The due date being settled, not the day it is paid.
  date: string;
  amount?: number;
  skip?: boolean;
}

export class RecordScheduledPaymentUseCase {
  constructor(
    private readonly expenses: FixedMonthlyExpenseRepository,
    private readonly ledger: FixedExpenseChargeLedger,
  ) {}

  // Marks one due date as paid (taking it from the wallet) or as skipped.
  async pay(userId: string, input: ScheduledPaymentInput): Promise<void> {
    const expense = await this.owned(userId, input.expenseId);
    if (occurrencesBetween(expense.schedule(), input.date, input.date).length === 0) {
      throw new DomainError('Ese gasto no tiene un pago en esa fecha');
    }
    const amount = input.skip ? 0 : (input.amount ?? Number(expense.amount));
    const done = await this.ledger.chargeAndDebit(userId, expense.id, input.date, amount, settlesByMonth(expense.frequency));
    if (!done) throw new DomainError('Ese pago ya está registrado');
  }

  async correct(userId: string, input: { expenseId: string; date: string; amount: number }): Promise<void> {
    const expense = await this.owned(userId, input.expenseId);
    // Totals only take the paid amount of what was marked by hand.
    if (expense.chargeMode === 'auto') {
      throw new DomainError('Es un cobro automático: cámbialo a manual para corregir el monto');
    }
    const byMonth = settlesByMonth(expense.frequency);
    if (!(await this.ledger.changeAmount(userId, expense.id, input.date, input.amount, byMonth))) {
      throw new DomainError('No hay un pago registrado que corregir');
    }
  }

  async undo(userId: string, input: { expenseId: string; date: string }, today: string = todayDateOnly()): Promise<void> {
    const expense = await this.owned(userId, input.expenseId);
    // The app would charge it again on the next visit.
    if (expense.chargeMode === 'auto' && input.date <= today) {
      throw new DomainError('Es un cobro automático: cámbialo a manual para desmarcarlo');
    }
    if (!(await this.ledger.refund(userId, expense.id, input.date, settlesByMonth(expense.frequency)))) {
      throw new DomainError('Ese pago no está registrado');
    }
  }

  private async owned(userId: string, id: string): Promise<FixedMonthlyExpense> {
    const expense = await this.expenses.findById(id);
    if (!expense || expense.userId !== userId) throw new NotFoundError('FixedMonthlyExpense', id);
    return expense;
  }
}
