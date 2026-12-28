import { ExpenseCategory } from '../../../domain/entities/expense-category.entity';
import { ExpenseCategoryRepository } from '../../../domain/repositories/expense-category.repository';
import { findOwnExpenseCategory } from './find-own-expense-category';

export class RenameExpenseCategoryUseCase {
  constructor(private readonly categoryRepository: ExpenseCategoryRepository) {}

  async execute(userId: string, id: string, name: string): Promise<ExpenseCategory> {
    const category = await findOwnExpenseCategory(this.categoryRepository, userId, id);
    category.rename(name);
    await this.categoryRepository.update(category);
    return category;
  }
}
