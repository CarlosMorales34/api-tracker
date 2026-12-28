import { ExpenseCategory } from '../../../domain/entities/expense-category.entity';
import { NotFoundError } from '../../../domain/errors/domain.error';
import { ExpenseCategoryRepository } from '../../../domain/repositories/expense-category.repository';

// Another user's category answers exactly like a missing one.
export async function findOwnExpenseCategory(
  repository: ExpenseCategoryRepository,
  userId: string,
  id: string,
): Promise<ExpenseCategory> {
  const category = await repository.findById(id);
  if (!category || category.userId !== userId) {
    throw new NotFoundError('ExpenseCategory', id);
  }
  return category;
}
