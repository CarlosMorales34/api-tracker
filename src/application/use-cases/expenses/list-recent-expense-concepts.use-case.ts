import { DailyExpenseRepository } from '../../../domain/repositories/daily-expense.repository';

export interface ExpenseConcept {
  name: string;
  amount: number;
  categoryId: string | null;
}

// How far back to look, and how many different concepts to return: the first
// ones are shown as shortcuts and the rest serve to suggest a category.
const HISTORY = 500;
const LIMIT = 30;

export class ListRecentExpenseConceptsUseCase {
  constructor(private readonly dailyExpenseRepository: DailyExpenseRepository) {}

  async execute(userId: string): Promise<ExpenseConcept[]> {
    const concepts = new Map<string, ExpenseConcept>();
    for (const expense of await this.dailyExpenseRepository.findRecentByUser(userId, HISTORY)) {
      const { name, amount, categoryId } = expense.toJSON();
      const key = name.trim().toLowerCase();
      const known = concepts.get(key);
      if (!known) concepts.set(key, { name: name.trim(), amount: Number(amount), categoryId: categoryId ?? null });
      else known.categoryId ??= categoryId ?? null;
    }
    return [...concepts.values()].slice(0, LIMIT);
  }
}
