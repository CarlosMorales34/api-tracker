import { FixedMonthlyExpense } from '../../../domain/entities/fixed-monthly-expense.entity';
import { FixedMonthlyExpenseRepository } from '../../../domain/repositories/fixed-monthly-expense.repository';
import { FixedExpenseChargeRepository } from '../../../domain/repositories/fixed-expense-charge.repository';
import { DomainError, NotFoundError } from '../../../domain/errors/domain.error';
import { UpdateFixedMonthlyExpenseDto } from '../../dtos/update-fixed-monthly-expense.dto';
import { todayDateOnly } from '../../../shared/utils/week';
import { requireScheduleSupport } from './schedule-support';

export class UpdateFixedExpenseUseCase {
  constructor(
    private readonly fixedMonthlyExpenseRepository: FixedMonthlyExpenseRepository,
    private readonly charges?: Pick<FixedExpenseChargeRepository, 'findByUser'>,
  ) {}

  async execute(userId: string, id: string, dto: UpdateFixedMonthlyExpenseDto): Promise<FixedMonthlyExpense> {
    const expense = await this.fixedMonthlyExpenseRepository.findById(id);
    if (!expense || expense.userId !== userId) {
      throw new NotFoundError('FixedMonthlyExpense', id);
    }

    await requireScheduleSupport(this.fixedMonthlyExpenseRepository, dto);
    // Paid dates are matched by date: moving them would charge them again.
    const movesDates =
      (dto.frequency !== undefined && dto.frequency !== expense.frequency) ||
      (dto.startDate !== undefined && dto.startDate !== expense.startDate);
    if (movesDates && (await this.charges?.findByUser(userId))?.some((charge) => charge.fixedExpenseId === id)) {
      throw new DomainError('Este gasto ya tiene pagos registrados: ponle fecha final y crea otro para cambiar sus fechas');
    }
    expense.applyUpdate(dto, todayDateOnly());
    await this.fixedMonthlyExpenseRepository.update(expense);
    return expense;
  }
}
