import { randomUUID } from 'node:crypto';
import { FixedMonthlyExpense } from '../../../domain/entities/fixed-monthly-expense.entity';
import { DomainError } from '../../../domain/errors/domain.error';
import { FixedMonthlyExpenseRepository } from '../../../domain/repositories/fixed-monthly-expense.repository';
import { CreateFixedMonthlyExpenseDto } from '../../dtos/create-fixed-monthly-expense.dto';
import { nthOccurrence } from '../../../shared/utils/scheduled-expense';
import { todayDateOnly } from '../../../shared/utils/week';
import { requireScheduleSupport } from './schedule-support';

export class CreateFixedExpenseUseCase {
  constructor(private readonly fixedMonthlyExpenseRepository: FixedMonthlyExpenseRepository) {}

  async execute(userId: string, dto: CreateFixedMonthlyExpenseDto): Promise<FixedMonthlyExpense> {
    const supported = await requireScheduleSupport(this.fixedMonthlyExpenseRepository, dto);
    // New ones wait to be marked as paid; without the columns only automatic fits.
    const chargeMode = dto.chargeMode ?? (supported ? 'manual' : 'auto');
    const expense = FixedMonthlyExpense.create({
      id: randomUUID(),
      userId,
      name: dto.name,
      amount: dto.amount,
      dayOfMonth: dto.dayOfMonth ?? null,
      description: dto.description ?? null,
      frequency: dto.frequency ?? 'monthly',
      startDate: dto.startDate ?? null,
      endDate: dto.endDate ?? null,
      chargeMode,
    });
    if (expense.frequency === 'monthly' && expense.dayOfMonth === null) {
      throw new DomainError('Indica el día de cobro');
    }
    // A manual one given by day counts from today, so no past month is overdue.
    if (chargeMode === 'manual' && !expense.startDate) {
      expense.applyUpdate({ startDate: todayDateOnly() });
      expense.applyUpdate({ dayOfMonth: dto.dayOfMonth ?? null });
    }
    if (dto.occurrences !== undefined) {
      if (expense.frequency === 'once') throw new DomainError('Un pago de una sola vez no lleva número de pagos');
      const last = nthOccurrence(expense.schedule(), dto.occurrences);
      if (!last) throw new DomainError('Indica la primera fecha para contar los pagos');
      expense.applyUpdate({ endDate: last });
    }
    await this.fixedMonthlyExpenseRepository.save(expense);
    return expense;
  }
}
