import { ExpenseCategory } from '../../../domain/entities/expense-category.entity';
import { ExpenseCategoryRepository } from '../../../domain/repositories/expense-category.repository';

export class ListExpenseCategoriesUseCase {
  constructor(private readonly categoryRepository: ExpenseCategoryRepository) {}

  async execute(userId: string): Promise<{ available: boolean; categories: ExpenseCategory[] }> {
    const categories = await this.categoryRepository.findAllByUserId(userId);
    return { available: categories !== null, categories: categories ?? [] };
  }
}
