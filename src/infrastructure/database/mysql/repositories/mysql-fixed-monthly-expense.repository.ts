import { Pool, RowDataPacket } from 'mysql2/promise';
import { FixedMonthlyExpense } from '../../../../domain/entities/fixed-monthly-expense.entity';
import { FixedMonthlyExpenseRepository } from '../../../../domain/repositories/fixed-monthly-expense.repository';
import type { ChargeMode, ExpenseFrequency } from '../../../../shared/utils/scheduled-expense';

interface FixedMonthlyExpenseRow extends RowDataPacket {
  id: string;
  user_id: string;
  name: string;
  amount: number;
  day_of_month: number | null;
  description: string | null;
  frequency?: ExpenseFrequency;
  start_date?: string | null;
  end_date?: string | null;
  charge_mode?: ChargeMode;
  manual_since?: string | null;
}

export class MysqlFixedMonthlyExpenseRepository implements FixedMonthlyExpenseRepository {
  // Only a found column is remembered, so running the migration needs no restart.
  private schedules = false;

  constructor(private readonly pool: Pool) {}

  async supportsSchedules(): Promise<boolean> {
    if (!this.schedules) {
      const [rows] = await this.pool.query<RowDataPacket[]>("SHOW COLUMNS FROM fixed_monthly_expenses LIKE 'charge_mode'");
      this.schedules = rows.length > 0;
    }
    return this.schedules;
  }

  async save(expense: FixedMonthlyExpense): Promise<void> {
    const json = expense.toJSON();
    const columns = ['id', 'user_id', 'name', 'amount', 'day_of_month', 'description'];
    const values: unknown[] = [json.id, expense.userId, json.name, json.amount, json.dayOfMonth, json.description];
    if (await this.supportsSchedules()) {
      columns.push('frequency', 'start_date', 'end_date', 'charge_mode', 'manual_since');
      values.push(json.frequency, json.startDate, json.endDate, json.chargeMode, json.manualSince);
    }
    await this.pool.query(
      `INSERT INTO fixed_monthly_expenses (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
      values,
    );
  }

  async update(expense: FixedMonthlyExpense): Promise<void> {
    const json = expense.toJSON();
    const columns = ['name', 'amount', 'day_of_month', 'description'];
    const values: unknown[] = [json.name, json.amount, json.dayOfMonth, json.description];
    if (await this.supportsSchedules()) {
      columns.push('frequency', 'start_date', 'end_date', 'charge_mode', 'manual_since');
      values.push(json.frequency, json.startDate, json.endDate, json.chargeMode, json.manualSince);
    }
    await this.pool.query(
      `UPDATE fixed_monthly_expenses SET ${columns.map((column) => `${column} = ?`).join(', ')} WHERE id = ?`,
      [...values, json.id],
    );
  }

  async findById(id: string): Promise<FixedMonthlyExpense | null> {
    const [rows] = await this.pool.query<FixedMonthlyExpenseRow[]>(
      'SELECT * FROM fixed_monthly_expenses WHERE id = ? LIMIT 1',
      [id],
    );
    const [row] = rows;
    return row ? this.toEntity(row) : null;
  }

  async findAllByUserId(userId: string): Promise<FixedMonthlyExpense[]> {
    const [rows] = await this.pool.query<FixedMonthlyExpenseRow[]>(
      'SELECT * FROM fixed_monthly_expenses WHERE user_id = ? ORDER BY created_at ASC',
      [userId],
    );
    return rows.map((row) => this.toEntity(row));
  }

  async deleteById(id: string): Promise<void> {
    await this.pool.query('DELETE FROM fixed_monthly_expenses WHERE id = ?', [id]);
  }

  private toEntity(row: FixedMonthlyExpenseRow): FixedMonthlyExpense {
    return FixedMonthlyExpense.fromPersistence({
      id: row.id,
      userId: row.user_id,
      name: row.name,
      amount: row.amount,
      dayOfMonth: row.day_of_month,
      description: row.description,
      frequency: row.frequency,
      startDate: row.start_date,
      endDate: row.end_date,
      chargeMode: row.charge_mode,
      manualSince: row.manual_since,
    });
  }
}
