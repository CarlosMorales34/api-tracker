import { Pool, RowDataPacket } from 'mysql2/promise';
import { FinanceDebtPaymentRepository } from '../../../../domain/repositories/finance-debt-payment.repository';

interface SumRow extends RowDataPacket {
  total: number | null;
}

export class MysqlFinanceDebtPaymentRepository implements FinanceDebtPaymentRepository {
  constructor(private readonly pool: Pool) {}

  async sumByUser(userId: string): Promise<number> {
    const [rows] = await this.pool.query<SumRow[]>(
      'SELECT COALESCE(SUM(amount), 0) AS total FROM finance_debt_payments WHERE user_id = ?',
      [userId],
    );
    return rows[0]?.total ?? 0;
  }

  async sumByUserAndWeek(userId: string, weekStartDate: string): Promise<number> {
    const [rows] = await this.pool.query<SumRow[]>(
      'SELECT COALESCE(SUM(amount), 0) AS total FROM finance_debt_payments WHERE user_id = ? AND week_start_date = ?',
      [userId, weekStartDate],
    );
    return rows[0]?.total ?? 0;
  }

  async sumInterestByUserAndWeek(userId: string, weekStartDate: string): Promise<number> {
    const [rows] = await this.pool.query<SumRow[]>(
      'SELECT COALESCE(SUM(interest_amount), 0) AS total FROM finance_debt_payments WHERE user_id = ? AND week_start_date = ?',
      [userId, weekStartDate],
    );
    return rows[0]?.total ?? 0;
  }

  async sumInterestByUserAndDateRange(userId: string, from: string, to: string): Promise<number> {
    const [rows] = await this.pool.query<SumRow[]>(
      'SELECT COALESCE(SUM(interest_amount), 0) AS total FROM finance_debt_payments WHERE user_id = ? AND week_start_date BETWEEN ? AND ?',
      [userId, from, to],
    );
    return rows[0]?.total ?? 0;
  }
}
