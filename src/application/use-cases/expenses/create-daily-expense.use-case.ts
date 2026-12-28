import { randomUUID } from 'node:crypto';
import { DailyExpense } from '../../../domain/entities/daily-expense.entity';
import { DailyExpenseRepository } from '../../../domain/repositories/daily-expense.repository';
import { FinanceSettingsRepository } from '../../../domain/repositories/finance-settings.repository';
import { ExpenseCategoryRepository } from '../../../domain/repositories/expense-category.repository';
import { CreateDailyExpenseDto } from '../../dtos/create-daily-expense.dto';
import { findOwnExpenseCategory } from './find-own-expense-category';

export class CreateDailyExpenseUseCase {
  constructor(
    private readonly dailyExpenseRepository: DailyExpenseRepository,
    private readonly financeSettingsRepository: FinanceSettingsRepository,
    private readonly categoryRepository: ExpenseCategoryRepository,
  ) {}

  async execute(userId: string, dto: CreateDailyExpenseDto): Promise<DailyExpense> {
    if (dto.categoryId) await findOwnExpenseCategory(this.categoryRepository, userId, dto.categoryId);

    const expense = DailyExpense.create({
      id: randomUUID(),
      userId,
      name: dto.name,
      amount: dto.amount,
      expenseDate: dto.expenseDate,
      categoryId: dto.categoryId ?? null,
    });

    await this.dailyExpenseRepository.save(expense);
    await this.financeSettingsRepository.adjustWalletBalance(userId, -expense.amount);
    return expense;
  }
}
