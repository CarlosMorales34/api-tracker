import { ExpenseCategory } from '../entities/expense-category.entity';

export interface CategoryTotal {
  // null = uncategorized.
  categoryId: string | null;
  name: string | null;
  total: number;
}

export interface ExpenseCategoryRepository {
  // null = categories are not available yet (migration 042 not applied).
  findAllByUserId(userId: string): Promise<ExpenseCategory[] | null>;
  findById(id: string): Promise<ExpenseCategory | null>;
  save(category: ExpenseCategory): Promise<void>;
  update(category: ExpenseCategory): Promise<void>;
  // Its expenses become uncategorized.
  deleteById(id: string): Promise<void>;
  sumDailyExpensesByCategory(userId: string, from: string, to: string): Promise<CategoryTotal[]>;
}
