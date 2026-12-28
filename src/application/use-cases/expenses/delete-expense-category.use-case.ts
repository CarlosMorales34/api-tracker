import { ExpenseCategoryRepository } from '../../../domain/repositories/expense-category.repository';
import { findOwnExpenseCategory } from './find-own-expense-category';

export class DeleteExpenseCategoryUseCase {
  constructor(private readonly categoryRepository: ExpenseCategoryRepository) {}

  async execute(userId: string, id: string): Promise<void> {
    await findOwnExpenseCategory(this.categoryRepository, userId, id);
    await this.categoryRepository.deleteById(id);
  }
}
