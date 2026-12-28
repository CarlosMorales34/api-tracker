import { UNCATEGORIZED_NAME } from '../../../domain/entities/expense-category.entity';
import { ExpenseCategoryRepository } from '../../../domain/repositories/expense-category.repository';
import { monthlyOccurrenceDate, round2 } from '../../../shared/utils/finance-calculations';
import { todayDateOnly } from '../../../shared/utils/week';

export interface SpendingByCategory {
  month: string;
  total: number;
  categories: { categoryId: string | null; name: string; total: number }[];
}

// Daily expenses only: fixed expenses have no category.
export class GetSpendingByCategoryUseCase {
  constructor(private readonly categoryRepository: ExpenseCategoryRepository) {}

  async execute(userId: string, month = todayDateOnly().slice(0, 7)): Promise<SpendingByCategory> {
    const [year, monthNumber] = month.split('-').map(Number) as [number, number];
    // Day 31 clamps to the last day of the month.
    const rows = await this.categoryRepository.sumDailyExpensesByCategory(
      userId,
      `${month}-01`,
      monthlyOccurrenceDate(year, monthNumber, 31),
    );

    const categories = rows
      .map((row) => ({ categoryId: row.categoryId, name: row.name ?? UNCATEGORIZED_NAME, total: round2(row.total) }))
      .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'es'));
    // Whole cents, so decimals never drift.
    const cents = categories.reduce((sum, category) => sum + Math.round(category.total * 100), 0);

    return { month, total: cents / 100, categories };
  }
}
