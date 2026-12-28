import { randomUUID } from 'node:crypto';
import { Pool, RowDataPacket } from 'mysql2/promise';
import { FixedExpenseChargeLedger } from '../../../../domain/repositories/fixed-expense-charge.repository';

interface MysqlError extends Error {
  code?: string;
}

export class MysqlFixedExpenseChargeRepository implements FixedExpenseChargeLedger {
  constructor(private readonly pool: Pool) {}

  async hasChargeInMonth(fixedExpenseId: string, date: string): Promise<boolean> {
    const monthStart = `${date.slice(0, 7)}-01`;
    const [existing] = await this.pool.query<RowDataPacket[]>(
      `SELECT 1 FROM fixed_expense_charges
       WHERE fixed_expense_id = ? AND charge_date >= ? AND charge_date < DATE_ADD(?, INTERVAL 1 MONTH) LIMIT 1`,
      [fixedExpenseId, monthStart, monthStart],
    );
    return existing.length > 0;
  }

  async createIfNotExists(fixedExpenseId: string, chargeDate: string, amount: number): Promise<boolean> {
    // A change of due day yields a different charge_date, which the UNIQUE key
    // alone would accept as a second charge in the same month.
    if (await this.hasChargeInMonth(fixedExpenseId, chargeDate)) return false;

    // Plain INSERT (sin ON DUPLICATE KEY): o se inserta (fila nueva, true) o
    // truena por la UNIQUE(fixed_expense_id, charge_date) (ya existía,
    // false). affectedRows de un ON DUPLICATE KEY UPDATE no es confiable
    // acá para distinguir "insert nuevo" de "no-op" (MariaDB lo reportó
    // como 1 en ambos casos, causando doble descuento en la cartera).
    try {
      await this.pool.query('INSERT INTO fixed_expense_charges (id, fixed_expense_id, charge_date, amount) VALUES (?, ?, ?, ?)', [
        randomUUID(),
        fixedExpenseId,
        chargeDate,
        amount,
      ]);
      return true;
    } catch (error) {
      if ((error as MysqlError).code === 'ER_DUP_ENTRY') {
        return false;
      }
      throw error;
    }
  }

  async chargeAndDebit(userId: string, fixedExpenseId: string, chargeDate: string, amount: number): Promise<boolean> {
    const monthStart = `${chargeDate.slice(0, 7)}-01`;
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      // Locking the expense makes concurrent charges of it wait for each other.
      const [owned] = await connection.query<RowDataPacket[]>(
        'SELECT id FROM fixed_monthly_expenses WHERE id = ? AND user_id = ? FOR UPDATE',
        [fixedExpenseId, userId],
      );
      const [existing] = await connection.query<RowDataPacket[]>(
        `SELECT 1 FROM fixed_expense_charges
         WHERE fixed_expense_id = ? AND charge_date >= ? AND charge_date < DATE_ADD(?, INTERVAL 1 MONTH) LIMIT 1`,
        [fixedExpenseId, monthStart, monthStart],
      );
      if (!owned[0] || existing.length > 0) {
        await connection.rollback();
        return false;
      }
      await connection.query('INSERT INTO fixed_expense_charges (id, fixed_expense_id, charge_date, amount) VALUES (?, ?, ?, ?)', [
        randomUUID(),
        fixedExpenseId,
        chargeDate,
        amount,
      ]);
      await connection.query(
        `INSERT INTO user_finance_settings (user_id, wallet_balance) VALUES (?, ?)
         ON DUPLICATE KEY UPDATE wallet_balance = wallet_balance + VALUES(wallet_balance)`,
        [userId, -amount],
      );
      await connection.commit();
      return true;
    } catch (error) {
      await connection.rollback();
      if ((error as MysqlError).code === 'ER_DUP_ENTRY') return false;
      throw error;
    } finally {
      connection.release();
    }
  }

  async sumByUserAndDateRange(userId: string, from: string, to: string): Promise<number> {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      `SELECT COALESCE(SUM(c.amount), 0) AS total
       FROM fixed_expense_charges c
       JOIN fixed_monthly_expenses e ON e.id = c.fixed_expense_id
       WHERE e.user_id = ? AND c.charge_date BETWEEN ? AND ?`,
      [userId, from, to],
    );
    return rows[0]?.total ?? 0;
  }
}
