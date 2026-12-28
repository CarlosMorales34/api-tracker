import { randomUUID } from 'node:crypto';
import { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise';
import { FixedExpenseChargeLedger } from '../../../../domain/repositories/fixed-expense-charge.repository';
import { toCents } from '../../../../shared/utils/finance-calculations';
import type { ScheduledCharge } from '../../../../shared/utils/scheduled-expense';

interface MysqlError extends Error {
  code?: string;
}

// The charge of one occurrence: any of its month, or that exact date.
const matching = (byMonth: boolean) =>
  byMonth
    ? 'WHERE fixed_expense_id = ? AND charge_date >= ? AND charge_date < DATE_ADD(?, INTERVAL 1 MONTH)'
    : 'WHERE fixed_expense_id = ? AND charge_date = ?';

const matchingParams = (fixedExpenseId: string, date: string, byMonth: boolean) => {
  const monthStart = `${date.slice(0, 7)}-01`;
  return byMonth ? [fixedExpenseId, monthStart, monthStart] : [fixedExpenseId, date];
};

const moveWallet = (connection: PoolConnection, userId: string, delta: number) =>
  connection.query(
    `INSERT INTO user_finance_settings (user_id, wallet_balance) VALUES (?, ?)
     ON DUPLICATE KEY UPDATE wallet_balance = wallet_balance + VALUES(wallet_balance)`,
    [userId, delta],
  );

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

  async hasChargeOn(fixedExpenseId: string, date: string): Promise<boolean> {
    const [existing] = await this.pool.query<RowDataPacket[]>(
      'SELECT 1 FROM fixed_expense_charges WHERE fixed_expense_id = ? AND charge_date = ? LIMIT 1',
      [fixedExpenseId, date],
    );
    return existing.length > 0;
  }

  async findByUser(userId: string): Promise<ScheduledCharge[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      `SELECT c.fixed_expense_id, DATE_FORMAT(c.charge_date, '%Y-%m-%d') AS charge_date, c.amount,
              DATE_FORMAT(c.created_at, '%Y-%m-%d') AS settled_on
       FROM fixed_expense_charges c
       JOIN fixed_monthly_expenses e ON e.id = c.fixed_expense_id
       WHERE e.user_id = ?`,
      [userId],
    );
    return rows.map((row) => ({
      fixedExpenseId: String(row.fixed_expense_id),
      chargeDate: String(row.charge_date),
      amount: Number(row.amount),
      settledOn: String(row.settled_on),
    }));
  }

  async createIfNotExists(fixedExpenseId: string, chargeDate: string, amount: number, byMonth = true): Promise<boolean> {
    // A change of due day yields a different charge_date, which the UNIQUE key
    // alone would accept as a second charge in the same month.
    const settled = byMonth ? this.hasChargeInMonth(fixedExpenseId, chargeDate) : this.hasChargeOn(fixedExpenseId, chargeDate);
    if (await settled) return false;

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

  async chargeAndDebit(
    userId: string,
    fixedExpenseId: string,
    chargeDate: string,
    amount: number,
    byMonth = true,
  ): Promise<boolean> {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      // Locking the expense makes concurrent charges of it wait for each other.
      const [owned] = await connection.query<RowDataPacket[]>(
        'SELECT id FROM fixed_monthly_expenses WHERE id = ? AND user_id = ? FOR UPDATE',
        [fixedExpenseId, userId],
      );
      const [existing] = await connection.query<RowDataPacket[]>(
        `SELECT 1 FROM fixed_expense_charges ${matching(byMonth)} LIMIT 1`,
        matchingParams(fixedExpenseId, chargeDate, byMonth),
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
      await moveWallet(connection, userId, -amount);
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

  async refund(userId: string, fixedExpenseId: string, date: string, byMonth: boolean): Promise<boolean> {
    return this.withCharge(userId, fixedExpenseId, date, byMonth, async (connection, charge) => {
      await connection.query('DELETE FROM fixed_expense_charges WHERE id = ?', [charge.id]);
      await moveWallet(connection, userId, charge.amount);
      return true;
    });
  }

  async changeAmount(userId: string, fixedExpenseId: string, date: string, amount: number, byMonth: boolean): Promise<boolean> {
    return this.withCharge(userId, fixedExpenseId, date, byMonth, async (connection, charge) => {
      // A skipped date was never paid: there is no amount to correct.
      if (charge.amount === 0) return false;
      await connection.query('UPDATE fixed_expense_charges SET amount = ? WHERE id = ?', [amount, charge.id]);
      await moveWallet(connection, userId, (toCents(charge.amount) - toCents(amount)) / 100);
      return true;
    });
  }

  // Runs `change` on the charge of an owned expense, in one transaction.
  private async withCharge(
    userId: string,
    fixedExpenseId: string,
    date: string,
    byMonth: boolean,
    change: (connection: PoolConnection, charge: { id: string; amount: number }) => Promise<boolean>,
  ): Promise<boolean> {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      const [owned] = await connection.query<RowDataPacket[]>(
        'SELECT id FROM fixed_monthly_expenses WHERE id = ? AND user_id = ? FOR UPDATE',
        [fixedExpenseId, userId],
      );
      const [rows] = await connection.query<RowDataPacket[]>(
        `SELECT id, amount FROM fixed_expense_charges ${matching(byMonth)} LIMIT 1`,
        matchingParams(fixedExpenseId, date, byMonth),
      );
      const changed =
        !!owned[0] && !!rows[0] && (await change(connection, { id: String(rows[0].id), amount: Number(rows[0].amount) }));
      await (changed ? connection.commit() : connection.rollback());
      return changed;
    } catch (error) {
      await connection.rollback();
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
