import { randomUUID } from 'node:crypto';
import { ExpenseCategory } from '../../../domain/entities/expense-category.entity';
import { ExpenseCategoryRepository } from '../../../domain/repositories/expense-category.repository';

export class CreateExpenseCategoryUseCase {
  constructor(private readonly categoryRepository: ExpenseCategoryRepository) {}

  async execute(userId: string, name: string): Promise<ExpenseCategory> {
    const category = ExpenseCategory.create({ id: randomUUID(), userId, name });
    await this.categoryRepository.save(category);
    return category;
  }
}
