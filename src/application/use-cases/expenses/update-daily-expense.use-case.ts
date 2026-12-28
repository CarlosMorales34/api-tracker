import { DailyExpense } from '../../../domain/entities/daily-expense.entity';
import { DailyExpenseRepository } from '../../../domain/repositories/daily-expense.repository';
import { FinanceSettingsRepository } from '../../../domain/repositories/finance-settings.repository';
import { NotFoundError } from '../../../domain/errors/domain.error';
import { ExpenseCategoryRepository } from '../../../domain/repositories/expense-category.repository';
import { UpdateDailyExpenseDto } from '../../dtos/update-daily-expense.dto';
import { findOwnExpenseCategory } from './find-own-expense-category';

export class UpdateDailyExpenseUseCase {
  constructor(
    private readonly dailyExpenseRepository: DailyExpenseRepository,
    private readonly financeSettingsRepository: FinanceSettingsRepository,
    private readonly categoryRepository: ExpenseCategoryRepository,
  ) {}

  async execute(userId: string, id: string, dto: UpdateDailyExpenseDto): Promise<DailyExpense> {
    const expense = await this.dailyExpenseRepository.findById(id);
    if (!expense || expense.userId !== userId) {
      throw new NotFoundError('DailyExpense', id);
    }

    if (dto.categoryId) await findOwnExpenseCategory(this.categoryRepository, userId, dto.categoryId);

    const previousAmount = expense.amount;
    expense.applyUpdate(dto);
    await this.dailyExpenseRepository.update(expense);

    if (dto.amount !== undefined && dto.amount !== previousAmount) {
      await this.financeSettingsRepository.adjustWalletBalance(userId, previousAmount - expense.amount);
    }
    return expense;
  }
}
