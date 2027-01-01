import { Pool, RowDataPacket } from 'mysql2/promise';
import { Debt, DebtRecord } from '../../../../domain/entities/debt.entity';
import { DomainError } from '../../../../domain/errors/domain.error';
import { FinanceDebtRepository } from '../../../../domain/repositories/finance-debt.repository';

const MIGRATION_MISSING = 'El control de deudas aún no está disponible: falta la migración 049';

const isMissingTable = (error: unknown) => (error as { code?: string }).code === 'ER_NO_SUCH_TABLE';

export class MysqlFinanceDebtRepository implements FinanceDebtRepository {
  constructor(private readonly pool: Pool) {}

  async isAvailable(): Promise<boolean> {
    try {
      await this.pool.query('SELECT 1 FROM finance_debt_records LIMIT 1');
      return true;
    } catch (error) {
      if (isMissingTable(error)) return false;
      throw error;
    }
  }

  async findDebts(userId: string): Promise<Debt[]> {
    const rows = await this.rows('SELECT * FROM finance_debts WHERE user_id = ? ORDER BY created_at, name', [userId]);
    return rows.map(toDebt);
  }

  async findDebt(userId: string, id: string): Promise<Debt | null> {
    const rows = await this.rows('SELECT * FROM finance_debts WHERE user_id = ? AND id = ?', [userId, id]);
    return rows[0] ? toDebt(rows[0]) : null;
  }

  async saveDebt(debt: Debt): Promise<void> {
    await this.rows(
      `INSERT INTO finance_debts (id, user_id, name, amount, annual_rate, monthly_payment)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE name = VALUES(name), amount = VALUES(amount),
         annual_rate = VALUES(annual_rate), monthly_payment = VALUES(monthly_payment)`,
      [debt.id, debt.userId, debt.name, debt.amount, debt.annualRate, debt.monthlyPayment],
    );
  }

  // The payments go with it (ON DELETE CASCADE).
  async deleteDebt(userId: string, id: string): Promise<void> {
    await this.rows('DELETE FROM finance_debts WHERE user_id = ? AND id = ?', [userId, id]);
  }

  async findRecords(userId: string): Promise<DebtRecord[]> {
    const rows = await this.rows('SELECT * FROM finance_debt_records WHERE user_id = ? ORDER BY paid_on DESC, created_at DESC', [userId]);
    return rows.map(toRecord);
  }

  async findRecord(userId: string, id: string): Promise<DebtRecord | null> {
    const rows = await this.rows('SELECT * FROM finance_debt_records WHERE user_id = ? AND id = ?', [userId, id]);
    return rows[0] ? toRecord(rows[0]) : null;
  }

  async saveRecord(record: DebtRecord): Promise<void> {
    await this.rows(
      `INSERT INTO finance_debt_records (id, user_id, debt_id, paid_on, amount, interest_amount)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE paid_on = VALUES(paid_on), amount = VALUES(amount), interest_amount = VALUES(interest_amount)`,
      [record.id, record.userId, record.debtId, record.date, record.amount, record.interestAmount],
    );
  }

  async deleteRecord(userId: string, id: string): Promise<void> {
    await this.rows('DELETE FROM finance_debt_records WHERE user_id = ? AND id = ?', [userId, id]);
  }

  private async rows(sql: string, params: unknown[]): Promise<RowDataPacket[]> {
    try {
      const [rows] = await this.pool.query<RowDataPacket[]>(sql, params);
      return rows;
    } catch (error) {
      if (isMissingTable(error)) throw new DomainError(MIGRATION_MISSING);
      throw error;
    }
  }
}

function toDebt(row: RowDataPacket): Debt {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    name: String(row.name),
    amount: Number(row.amount),
    annualRate: row.annual_rate === null ? null : Number(row.annual_rate),
    monthlyPayment: row.monthly_payment === null ? null : Number(row.monthly_payment),
  };
}

function toRecord(row: RowDataPacket): DebtRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    debtId: String(row.debt_id),
    date: String(row.paid_on).slice(0, 10),
    amount: Number(row.amount),
    interestAmount: Number(row.interest_amount),
  };
}
