import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DailyExpense } from '../../../domain/entities/daily-expense.entity';
import { ExpenseCategory } from '../../../domain/entities/expense-category.entity';
import { MysqlDailyExpenseRepository } from '../../../infrastructure/database/mysql/repositories/mysql-daily-expense.repository';
import { MysqlExpenseCategoryRepository } from '../../../infrastructure/database/mysql/repositories/mysql-expense-category.repository';
import {
  createDailyExpenseSchema,
  createExpenseCategorySchema,
  expenseTrendQuerySchema,
  spendingByCategoryQuerySchema,
  updateDailyExpenseSchema,
} from '../../../presentation/validators/expenses.validators';
import { CreateDailyExpenseUseCase } from './create-daily-expense.use-case';
import { CreateExpenseCategoryUseCase } from './create-expense-category.use-case';
import { DeleteExpenseCategoryUseCase } from './delete-expense-category.use-case';
import { GetMonthlyTrendUseCase } from './get-monthly-trend.use-case';
import { GetSpendingByCategoryUseCase } from './get-spending-by-category.use-case';
import { ListExpenseCategoriesUseCase } from './list-expense-categories.use-case';
import { RenameExpenseCategoryUseCase } from './rename-expense-category.use-case';
import { UpdateDailyExpenseUseCase } from './update-daily-expense.use-case';

const CATEGORY_ID = '11111111-1111-4111-8111-111111111111';

const dbError = (code: string) => Object.assign(new Error(code), { code });

function categoryRepo(ownerId = 'u1') {
  return {
    findById: vi.fn(async (id: string) => ExpenseCategory.fromPersistence({ id, userId: ownerId, name: 'Comida' })),
    save: vi.fn(),
    update: vi.fn(),
    deleteById: vi.fn(),
  };
}

function dailyRepo(existing?: DailyExpense) {
  return { save: vi.fn(), update: vi.fn(), findById: vi.fn(async () => existing ?? null) };
}

const wallet = () => ({ adjustWalletBalance: vi.fn() });

const expense = (categoryId?: string | null) =>
  DailyExpense.fromPersistence({ id: 'e1', userId: 'u1', name: 'Café', amount: 50, expenseDate: '2026-12-01', categoryId });

describe('expense category names', () => {
  it('trims the name', () => {
    expect(ExpenseCategory.create({ id: 'c1', userId: 'u1', name: '  Comida ' }).name).toBe('Comida');
  });

  it.each(['', '   ', 'x'.repeat(61), 'Sin categoría', 'sin categoria'])('rejects "%s"', (name) => {
    expect(() => ExpenseCategory.create({ id: 'c1', userId: 'u1', name })).toThrow();
  });
});

describe('expense category create, rename and delete', () => {
  it('creates a category for the authenticated user', async () => {
    const repo = categoryRepo();
    const created = await new CreateExpenseCategoryUseCase(repo as any).execute('u1', 'Comida');
    expect(created.toJSON()).toEqual({ id: expect.any(String), name: 'Comida' });
    expect(repo.save).toHaveBeenCalledWith(created);
    expect(created.userId).toBe('u1');
  });

  it('reports a repeated name as a conflict', async () => {
    const repo = new MysqlExpenseCategoryRepository({ query: async () => Promise.reject(dbError('ER_DUP_ENTRY')) } as any);
    await expect(new CreateExpenseCategoryUseCase(repo).execute('u1', 'Comida')).rejects.toMatchObject({ name: 'ConflictError' });
  });

  it('renames an own category', async () => {
    const repo = categoryRepo();
    const renamed = await new RenameExpenseCategoryUseCase(repo as any).execute('u1', CATEGORY_ID, 'Despensa');
    expect(renamed.toJSON()).toEqual({ id: CATEGORY_ID, name: 'Despensa' });
    expect(repo.update).toHaveBeenCalledWith(renamed);
  });

  it('deletes an own category', async () => {
    const repo = categoryRepo();
    await new DeleteExpenseCategoryUseCase(repo as any).execute('u1', CATEGORY_ID);
    expect(repo.deleteById).toHaveBeenCalledWith(CATEGORY_ID);
  });

  it("rejects renaming or deleting another user's category", async () => {
    const repo = categoryRepo('someone-else');
    await expect(new RenameExpenseCategoryUseCase(repo as any).execute('u1', CATEGORY_ID, 'X')).rejects.toThrow('was not found');
    await expect(new DeleteExpenseCategoryUseCase(repo as any).execute('u1', CATEGORY_ID)).rejects.toThrow('was not found');
    expect(repo.update).not.toHaveBeenCalled();
    expect(repo.deleteById).not.toHaveBeenCalled();
  });
});

describe('daily expense category', () => {
  const dto = { name: 'Café', amount: 50, expenseDate: '2026-12-01' };

  it('leaves an expense uncategorized by default', async () => {
    const repo = dailyRepo();
    const categories = categoryRepo();
    const created = await new CreateDailyExpenseUseCase(repo as any, wallet() as any, categories as any).execute('u1', dto);
    expect(created.toJSON().categoryId).toBeNull();
    expect(categories.findById).not.toHaveBeenCalled();
  });

  it('saves an own category on a new expense', async () => {
    const repo = dailyRepo();
    const money = wallet();
    const created = await new CreateDailyExpenseUseCase(repo as any, money as any, categoryRepo() as any).execute('u1', {
      ...dto,
      categoryId: CATEGORY_ID,
    });
    expect(created.toJSON().categoryId).toBe(CATEGORY_ID);
    expect(money.adjustWalletBalance).toHaveBeenCalledWith('u1', -50);
  });

  it("rejects another user's category without saving or charging the wallet", async () => {
    const repo = dailyRepo();
    const money = wallet();
    const useCase = new CreateDailyExpenseUseCase(repo as any, money as any, categoryRepo('someone-else') as any);
    await expect(useCase.execute('u1', { ...dto, categoryId: CATEGORY_ID })).rejects.toThrow('was not found');
    expect(repo.save).not.toHaveBeenCalled();
    expect(money.adjustWalletBalance).not.toHaveBeenCalled();
  });

  it('assigns, keeps and clears the category on update without touching the wallet', async () => {
    const existing = expense(null);
    const repo = dailyRepo(existing);
    const money = wallet();
    const useCase = new UpdateDailyExpenseUseCase(repo as any, money as any, categoryRepo() as any);

    expect((await useCase.execute('u1', 'e1', { categoryId: CATEGORY_ID })).toJSON().categoryId).toBe(CATEGORY_ID);
    expect((await useCase.execute('u1', 'e1', { name: 'Té' })).toJSON().categoryId).toBe(CATEGORY_ID);
    expect((await useCase.execute('u1', 'e1', { categoryId: null })).toJSON().categoryId).toBeNull();
    expect(money.adjustWalletBalance).not.toHaveBeenCalled();
  });

  it("rejects moving an expense to another user's category", async () => {
    const repo = dailyRepo(expense(null));
    const useCase = new UpdateDailyExpenseUseCase(repo as any, wallet() as any, categoryRepo('someone-else') as any);
    await expect(useCase.execute('u1', 'e1', { categoryId: CATEGORY_ID })).rejects.toThrow('was not found');
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('accepts an optional category id in the request body', () => {
    expect(createDailyExpenseSchema.parse(dto)).toEqual(dto);
    expect(createDailyExpenseSchema.parse({ ...dto, categoryId: CATEGORY_ID }).categoryId).toBe(CATEGORY_ID);
    expect(updateDailyExpenseSchema.parse({ categoryId: null })).toEqual({ categoryId: null });
    expect(createDailyExpenseSchema.safeParse({ ...dto, categoryId: 'x' }).success).toBe(false);
    expect(createExpenseCategorySchema.safeParse({ name: ' ' }).success).toBe(false);
  });
});

describe('daily expenses before migration 042', () => {
  function recordingPool(rows: object[] = []) {
    const calls: { sql: string; params: unknown[] }[] = [];
    return {
      calls,
      query: async (sql: string, params: unknown[]) => {
        calls.push({ sql, params });
        return [rows];
      },
    };
  }
  const oldRow = { id: 'e1', user_id: 'u1', name: 'Café', amount: 50, expense_date: '2026-12-01' };

  it('saves an expense without naming the new column', async () => {
    const pool = recordingPool();
    await new MysqlDailyExpenseRepository(pool as any).save(expense(null));
    expect(pool.calls[0]!.sql).not.toContain('category_id');
  });

  it('updates an old row without naming the new column, even when clearing the category', async () => {
    const pool = recordingPool([oldRow]);
    const repo = new MysqlDailyExpenseRepository(pool as any);
    const found = (await repo.findById('e1'))!;
    expect(found.toJSON().categoryId).toBeNull();
    found.applyUpdate({ amount: 60, categoryId: null });
    await repo.update(found);
    expect(pool.calls[1]!.sql).not.toContain('category_id');
  });

  it('writes the column once it exists', async () => {
    const pool = recordingPool();
    const repo = new MysqlDailyExpenseRepository(pool as any);
    await repo.save(expense(CATEGORY_ID));
    await repo.update(expense(null));
    expect(pool.calls[0]!.params).toContain(CATEGORY_ID);
    expect(pool.calls[1]!.sql).toContain('category_id = ?');
  });

  it('reports categories as unavailable instead of failing', async () => {
    const repo = new MysqlExpenseCategoryRepository({ query: async () => Promise.reject(dbError('ER_NO_SUCH_TABLE')) } as any);
    await expect(new ListExpenseCategoriesUseCase(repo).execute('u1')).resolves.toEqual({ available: false, categories: [] });
    await expect(new CreateExpenseCategoryUseCase(repo).execute('u1', 'Comida')).rejects.toThrow('migración 042');
  });

  it('still totals the month as uncategorized', async () => {
    const pool = {
      query: async (sql: string) => {
        if (sql.includes('expense_categories')) throw dbError('ER_NO_SUCH_TABLE');
        return [[{ category_id: null, name: null, total: 80 }]];
      },
    };
    const useCase = new GetSpendingByCategoryUseCase(new MysqlExpenseCategoryRepository(pool as any));
    await expect(useCase.execute('u1', '2026-12')).resolves.toEqual({
      month: '2026-12',
      total: 80,
      categories: [{ categoryId: null, name: 'Sin categoría', total: 80 }],
    });
  });
});

describe('spending by category', () => {
  it("scopes the month to the user, labels uncategorized and adds cents exactly, largest first", async () => {
    const pool = {
      query: vi.fn(async (_sql: string, _params: unknown[]) => [
        [
          { category_id: null, name: null, total: 0.1 },
          { category_id: 'c1', name: 'Comida', total: 0.2 },
        ],
      ]),
    };
    const result = await new GetSpendingByCategoryUseCase(new MysqlExpenseCategoryRepository(pool as any)).execute('u1', '2026-02');
    expect(result.total).toBe(0.3);
    expect(result.categories.map((c) => c.name)).toEqual(['Comida', 'Sin categoría']);
    expect(pool.query.mock.calls[0]![1]).toEqual(['u1', '2026-02-01', '2026-02-28']);
  });

  it('accepts only a YYYY-MM month and 1 to 12 trend months', () => {
    expect(spendingByCategoryQuerySchema.safeParse({ month: '2026-12' }).success).toBe(true);
    expect(spendingByCategoryQuerySchema.safeParse({}).success).toBe(true);
    expect(spendingByCategoryQuerySchema.safeParse({ month: '2026-13' }).success).toBe(false);
    expect(expenseTrendQuerySchema.parse({ months: '3' })).toEqual({ months: 3 });
    expect(expenseTrendQuerySchema.safeParse({ months: '13' }).success).toBe(false);
  });
});

describe('monthly income vs expense trend', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-01-15T18:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('uses the current-month formula now and only what was really charged in past months', async () => {
    const money = { sumByUserTypeAndMonth: vi.fn(async (_u: string, _t: string, year: number) => (year === 2026 ? 1000 : 0)) };
    const daily = { sumByUserAndMonth: vi.fn(async () => 0.1) };
    const charges = { sumByUserAndDateRange: vi.fn(async () => 0.2) };
    const debt = { sumInterestByUserAndDateRange: vi.fn(async () => 0) };
    const savings = { currentMonthFlow: vi.fn(async () => ({ income: 500, expense: 250 })) };
    const useCase = new GetMonthlyTrendUseCase(money as any, daily as any, charges, debt as any, savings);

    await expect(useCase.execute('u1', 3)).resolves.toEqual({
      months: [
        { month: '2026-11', income: 1000, expense: 0.3 },
        { month: '2026-12', income: 1000, expense: 0.3 },
        { month: '2027-01', income: 500, expense: 250 },
      ],
    });
    expect(debt.sumInterestByUserAndDateRange).toHaveBeenCalledWith('u1', '2026-11-01', '2026-11-30');
    expect(charges.sumByUserAndDateRange).toHaveBeenCalledWith('u1', '2026-12-01', '2026-12-31');
  });
});
