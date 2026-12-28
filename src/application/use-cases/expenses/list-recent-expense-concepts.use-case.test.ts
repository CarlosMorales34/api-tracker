import { describe, expect, it } from 'vitest';
import { DailyExpense } from '../../../domain/entities/daily-expense.entity';
import { ListRecentExpenseConceptsUseCase } from './list-recent-expense-concepts.use-case';

const expense = (name: string, amount: number, categoryId: string | null = null, userId = 'u') =>
  DailyExpense.fromPersistence({ id: name + amount, userId, name, amount, expenseDate: '2026-12-28', categoryId });

// Newest first, like the repository returns them.
const repository = (rows: DailyExpense[]) =>
  ({ findRecentByUser: async (userId: string) => rows.filter((row) => row.userId === userId) }) as any;

describe('recent expense concepts', () => {
  it('lists each concept once with its latest amount, ignoring case and spaces', async () => {
    const list = await new ListRecentExpenseConceptsUseCase(
      repository([expense('Café', 45, 'food'), expense('Uber', 90), expense(' café ', 40, 'other'), expense('UBER', 70, 'ride')]),
    ).execute('u');

    expect(list).toEqual([
      { name: 'Café', amount: 45, categoryId: 'food' },
      // The latest use had no category, so the last chosen one is kept.
      { name: 'Uber', amount: 90, categoryId: 'ride' },
    ]);
  });

  it('shows only the user own concepts and at most 30', async () => {
    const rows = [expense('Ajeno', 1, null, 'other'), ...Array.from({ length: 40 }, (_, i) => expense(`c${i}`, i + 1))];
    const list = await new ListRecentExpenseConceptsUseCase(repository(rows)).execute('u');

    expect(list).toHaveLength(30);
    expect(list.some((concept) => concept.name === 'Ajeno')).toBe(false);
  });
});
