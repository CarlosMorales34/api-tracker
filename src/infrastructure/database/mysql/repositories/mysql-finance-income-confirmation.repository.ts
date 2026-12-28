import { Pool, RowDataPacket } from 'mysql2/promise';
import { DomainError } from '../../../../domain/errors/domain.error';
import { MoneyEntry, MoneyEntryRecurrence } from '../../../../domain/entities/money-entry.entity';
import {
  ConfirmedOccurrence,
  DismissalScope,
  FinanceIncomeConfirmationRepository,
  IncomeDismissal,
  IncomeRecord,
} from '../../../../domain/repositories/finance-income-confirmation.repository';

interface MysqlError extends Error {
  code?: string;
}

interface IncomeRecordRow extends RowDataPacket {
  name: string;
  amount: number;
  currency: string | null;
  recurrence: MoneyEntryRecurrence;
  week_start_date: string;
  occurrence_date: string | null;
  created_at: Date;
}

export class MysqlFinanceIncomeConfirmationRepository implements FinanceIncomeConfirmationRepository {
  constructor(private readonly pool: Pool) {}

  async isAvailable(): Promise<boolean> {
    try {
      await this.pool.query('SELECT 1 FROM finance_income_confirmations LIMIT 1');
      return true;
    } catch (error) {
      if ((error as MysqlError).code === 'ER_NO_SUCH_TABLE') return false;
      throw error;
    }
  }

  async findIncomeRecords(userId: string): Promise<IncomeRecord[]> {
    const [rows] = await this.pool.query<IncomeRecordRow[]>(
      `SELECT e.name, e.amount, e.currency, e.recurrence, e.week_start_date, e.created_at, c.occurrence_date
       FROM finance_entries e
       LEFT JOIN finance_income_confirmations c ON c.entry_id = e.id
       WHERE e.user_id = ? AND e.type = 'income'`,
      [userId],
    );
    return rows.map((row) => ({
      name: row.name,
      amount: row.amount,
      currency: row.currency,
      recurrence: row.recurrence,
      weekStartDate: row.week_start_date,
      confirmedDate: row.occurrence_date,
      createdAt: new Date(row.created_at).getTime(),
    }));
  }

  async findConfirmedOccurrences(userId: string): Promise<ConfirmedOccurrence[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      'SELECT series_key, occurrence_date FROM finance_income_confirmations WHERE user_id = ?',
      [userId],
    );
    return rows.map((row) => ({ seriesKey: row.series_key, date: row.occurrence_date }));
  }

  async isConfirmed(userId: string, seriesKey: string, date: string): Promise<boolean> {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      'SELECT 1 FROM finance_income_confirmations WHERE user_id = ? AND series_key = ? AND occurrence_date = ? LIMIT 1',
      [userId, seriesKey, date],
    );
    return rows.length > 0;
  }

  async confirm(userId: string, seriesKey: string, date: string, entry: MoneyEntry): Promise<boolean> {
    const json = entry.toJSON();
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      await connection.query(
        `INSERT INTO finance_entries (id, user_id, type, name, amount, recurrence, week_start_date, currency) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [json.id, entry.userId, json.type, json.name, json.amount, json.recurrence, json.weekStartDate, json.currency],
      );
      // The UNIQUE (user_id, series_key, occurrence_date) makes a concurrent or
      // repeated confirmation fail here, before the wallet is touched.
      await connection.query(
        'INSERT INTO finance_income_confirmations (user_id, series_key, occurrence_date, entry_id) VALUES (?, ?, ?, ?)',
        [userId, seriesKey, date, json.id],
      );
      await connection.query(
        `INSERT INTO user_finance_settings (user_id, wallet_balance) VALUES (?, ?)
         ON DUPLICATE KEY UPDATE wallet_balance = wallet_balance + VALUES(wallet_balance)`,
        [userId, json.amount],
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

  async findDismissals(userId: string): Promise<IncomeDismissal[]> {
    try {
      const [rows] = await this.pool.query<RowDataPacket[]>(
        'SELECT series_key, occurrence_date, scope, created_at FROM finance_income_dismissals WHERE user_id = ?',
        [userId],
      );
      return rows.map((row) => ({
        seriesKey: row.series_key,
        date: row.occurrence_date,
        scope: row.scope,
        createdAt: new Date(row.created_at).getTime(),
      }));
    } catch (error) {
      if ((error as MysqlError).code === 'ER_NO_SUCH_TABLE') return [];
      throw error;
    }
  }

  async dismiss(userId: string, seriesKey: string, date: string, scope: DismissalScope): Promise<void> {
    try {
      // Dismissing again a series that had come back moves its date forward.
      await this.pool.query(
        `INSERT INTO finance_income_dismissals (user_id, series_key, occurrence_date, scope) VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE created_at = CURRENT_TIMESTAMP`,
        [userId, seriesKey, date, scope],
      );
    } catch (error) {
      if ((error as MysqlError).code === 'ER_NO_SUCH_TABLE') {
        throw new DomainError('Descartar ingresos aún no está disponible: falta la migración 043');
      }
      throw error;
    }
  }
}
