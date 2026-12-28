import { Pool, RowDataPacket } from 'mysql2/promise';
import { ExpenseCategory } from '../../../../domain/entities/expense-category.entity';
import { ConflictError, DomainError } from '../../../../domain/errors/domain.error';
import { CategoryTotal, ExpenseCategoryRepository } from '../../../../domain/repositories/expense-category.repository';

interface ExpenseCategoryRow extends RowDataPacket {
  id: string;
  user_id: string;
  name: string;
}

interface CategoryTotalRow extends RowDataPacket {
  category_id: string | null;
  name: string | null;
  total: number | string;
}

const UNAVAILABLE_MESSAGE = 'Las categorías aún no están disponibles: falta la migración 042';

const errorCode = (error: unknown) => (typeof error === 'object' && error !== null ? (error as { code?: string }).code : undefined);

// Migration 042 adds both the table and daily_expenses.category_id.
const isNotMigrated = (error: unknown) => ['ER_NO_SUCH_TABLE', 'ER_BAD_FIELD_ERROR'].includes(errorCode(error) ?? '');

export class MysqlExpenseCategoryRepository implements ExpenseCategoryRepository {
  constructor(private readonly pool: Pool) {}

  async findAllByUserId(userId: string): Promise<ExpenseCategory[] | null> {
    try {
      const [rows] = await this.pool.query<ExpenseCategoryRow[]>(
        'SELECT id, user_id, name FROM expense_categories WHERE user_id = ? ORDER BY name ASC',
        [userId],
      );
      return rows.map((row) => this.toEntity(row));
    } catch (error) {
      if (isNotMigrated(error)) return null;
      throw error;
    }
  }

  async findById(id: string): Promise<ExpenseCategory | null> {
    const [rows] = await this.run<ExpenseCategoryRow[]>('SELECT id, user_id, name FROM expense_categories WHERE id = ? LIMIT 1', [id]);
    const [row] = rows;
    return row ? this.toEntity(row) : null;
  }

  async save(category: ExpenseCategory): Promise<void> {
    await this.write(category, 'INSERT INTO expense_categories (id, user_id, name) VALUES (?, ?, ?)', [
      category.id,
      category.userId,
      category.name,
    ]);
  }

  async update(category: ExpenseCategory): Promise<void> {
    await this.write(category, 'UPDATE expense_categories SET name = ? WHERE id = ? AND user_id = ?', [
      category.name,
      category.id,
      category.userId,
    ]);
  }

  async deleteById(id: string): Promise<void> {
    await this.run('DELETE FROM expense_categories WHERE id = ?', [id]);
  }

  async sumDailyExpensesByCategory(userId: string, from: string, to: string): Promise<CategoryTotal[]> {
    const params = [userId, from, to];
    let rows: CategoryTotalRow[];
    try {
      [rows] = await this.pool.query<CategoryTotalRow[]>(
        `SELECT c.id AS category_id, c.name AS name, SUM(e.amount) AS total
         FROM daily_expenses e
         LEFT JOIN expense_categories c ON c.id = e.category_id AND c.user_id = e.user_id
         WHERE e.user_id = ? AND e.expense_date BETWEEN ? AND ?
         GROUP BY c.id, c.name`,
        params,
      );
    } catch (error) {
      if (!isNotMigrated(error)) throw error;
      [rows] = await this.pool.query<CategoryTotalRow[]>(
        `SELECT NULL AS category_id, NULL AS name, SUM(amount) AS total FROM daily_expenses
         WHERE user_id = ? AND expense_date BETWEEN ? AND ? HAVING COUNT(*) > 0`,
        params,
      );
    }
    return rows.map((row) => ({ categoryId: row.category_id, name: row.name, total: Number(row.total) }));
  }

  private async write(category: ExpenseCategory, sql: string, params: unknown[]): Promise<void> {
    try {
      await this.run(sql, params);
    } catch (error) {
      if (errorCode(error) === 'ER_DUP_ENTRY') throw new ConflictError('ExpenseCategory', category.name);
      throw error;
    }
  }

  private async run<T extends RowDataPacket[]>(sql: string, params: unknown[]): Promise<[T, unknown]> {
    try {
      return await this.pool.query<T>(sql, params);
    } catch (error) {
      if (isNotMigrated(error)) throw new DomainError(UNAVAILABLE_MESSAGE);
      throw error;
    }
  }

  private toEntity(row: ExpenseCategoryRow): ExpenseCategory {
    return ExpenseCategory.fromPersistence({ id: row.id, userId: row.user_id, name: row.name });
  }
}
