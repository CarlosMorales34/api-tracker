import { randomUUID } from 'node:crypto';
import { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise';
import { CardInstallmentPlan } from '../../../../domain/entities/card-installment.entity';
import { DomainError, NotFoundError } from '../../../../domain/errors/domain.error';
import { CardInstallmentRepository } from '../../../../domain/repositories/card-installment.repository';
import { installmentCents, toCents, unpaidInstallmentsCents } from '../../../../shared/utils/finance-calculations';

interface MysqlError extends Error {
  code?: string;
}

interface PlanRow extends RowDataPacket {
  id: string;
  user_id: string;
  card_id: string;
  name: string;
  total_amount: number;
  months: number;
  paid_count: number;
  purchase_date: string;
  first_due_date: string;
  added_to_balance: number;
}

const MIGRATION_MISSING = 'Las compras a meses aún no están disponibles: falta la migración 043';

const isMissingTable = (error: unknown) => (error as MysqlError).code === 'ER_NO_SUCH_TABLE';

export class MysqlCardInstallmentRepository implements CardInstallmentRepository {
  constructor(private readonly pool: Pool) {}

  async isAvailable(): Promise<boolean> {
    try {
      await this.pool.query('SELECT 1 FROM credit_card_installments LIMIT 1');
      return true;
    } catch (error) {
      if (isMissingTable(error)) return false;
      throw error;
    }
  }

  async findAllByUserId(userId: string): Promise<CardInstallmentPlan[]> {
    try {
      const [rows] = await this.pool.query<PlanRow[]>(
        'SELECT * FROM credit_card_installments WHERE user_id = ? ORDER BY purchase_date, created_at',
        [userId],
      );
      return rows.map(toPlan);
    } catch (error) {
      if (isMissingTable(error)) return [];
      throw error;
    }
  }

  async create(plan: CardInstallmentPlan): Promise<void> {
    await this.transaction(async (connection) => {
      const owed = await this.lockCard(connection, plan.userId, plan.cardId);
      const remaining = unpaidInstallmentsCents(toCents(plan.totalAmount), plan.months, plan.paidCount);

      if (plan.addedToBalance) {
        await this.setOwed(connection, plan.userId, plan.cardId, owed, toCents(owed) + remaining, `Compra a meses: ${plan.name}`);
      } else {
        const [others] = await connection.query<PlanRow[]>(
          'SELECT * FROM credit_card_installments WHERE user_id = ? AND card_id = ?',
          [plan.userId, plan.cardId],
        );
        const committed = others.reduce(
          (cents, row) => cents + unpaidInstallmentsCents(toCents(row.total_amount), row.months, row.paid_count),
          0,
        );
        if (toCents(owed) < committed + remaining) {
          throw new DomainError(
            `"Por pagar" ($${owed}) es menor que lo que falta de las compras a meses ($${(committed + remaining) / 100}): no puede incluirlas`,
          );
        }
      }

      await connection.query(
        `INSERT INTO credit_card_installments
           (id, user_id, card_id, name, total_amount, months, paid_count, purchase_date, first_due_date, added_to_balance)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          plan.id,
          plan.userId,
          plan.cardId,
          plan.name,
          plan.totalAmount,
          plan.months,
          plan.paidCount,
          plan.purchaseDate,
          plan.firstDueDate,
          plan.addedToBalance ? 1 : 0,
        ],
      );
    });
  }

  async pay(userId: string, planId: string, number: number, adjustBalances: boolean): Promise<{ alreadyPaid: boolean }> {
    return this.transaction(async (connection) => {
      const { row, owed } = await this.lockPlan(connection, userId, planId);
      // A second tap or a replayed offline request.
      if (number <= row.paid_count) return { alreadyPaid: true };
      if (number !== row.paid_count + 1 || number > row.months) {
        throw new DomainError(`La siguiente mensualidad por pagar es la ${row.paid_count + 1} de ${row.months}`);
      }

      if (adjustBalances) {
        const cents = installmentCents(toCents(row.total_amount), row.months, number);
        const reason = `Mensualidad ${number}/${row.months}: ${row.name}`;
        await this.setOwed(connection, userId, row.card_id, owed, Math.max(0, toCents(owed) - cents), reason);
        await connection.query(
          `INSERT INTO user_finance_settings (user_id, wallet_balance) VALUES (?, ?)
           ON DUPLICATE KEY UPDATE wallet_balance = wallet_balance + VALUES(wallet_balance)`,
          [userId, -cents / 100],
        );
      }
      await connection.query('UPDATE credit_card_installments SET paid_count = ? WHERE id = ?', [number, planId]);
      return { alreadyPaid: false };
    });
  }

  async delete(userId: string, planId: string): Promise<void> {
    await this.transaction(async (connection) => {
      const { row, owed } = await this.lockPlan(connection, userId, planId);
      const remaining = unpaidInstallmentsCents(toCents(row.total_amount), row.months, row.paid_count);
      if (row.added_to_balance && remaining > 0) {
        const reason = `Compra a meses eliminada: ${row.name}`;
        await this.setOwed(connection, userId, row.card_id, owed, Math.max(0, toCents(owed) - remaining), reason);
      }
      await connection.query('DELETE FROM credit_card_installments WHERE id = ?', [planId]);
    });
  }

  private async transaction<T>(work: (connection: PoolConnection) => Promise<T>): Promise<T> {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      const result = await work(connection);
      await connection.commit();
      return result;
    } catch (error) {
      await connection.rollback();
      if (isMissingTable(error)) throw new DomainError(MIGRATION_MISSING);
      throw error;
    } finally {
      connection.release();
    }
  }

  private async lockCard(connection: PoolConnection, userId: string, cardId: string): Promise<number> {
    const [rows] = await connection.query<RowDataPacket[]>(
      'SELECT amount_owed FROM credit_cards WHERE id = ? AND user_id = ? FOR UPDATE',
      [cardId, userId],
    );
    if (!rows[0]) throw new NotFoundError('CreditCard', cardId);
    return rows[0].amount_owed;
  }

  // Card first, then plan: the same order as `create`, so they cannot deadlock.
  private async lockPlan(connection: PoolConnection, userId: string, planId: string): Promise<{ row: PlanRow; owed: number }> {
    const [found] = await connection.query<PlanRow[]>(
      'SELECT card_id FROM credit_card_installments WHERE id = ? AND user_id = ?',
      [planId, userId],
    );
    if (!found[0]) throw new NotFoundError('CardInstallment', planId);
    const owed = await this.lockCard(connection, userId, found[0].card_id);
    const [rows] = await connection.query<PlanRow[]>(
      'SELECT * FROM credit_card_installments WHERE id = ? AND user_id = ? FOR UPDATE',
      [planId, userId],
    );
    if (!rows[0]) throw new NotFoundError('CardInstallment', planId);
    return { row: rows[0], owed };
  }

  // Leaves the same audit trail as correcting the balance by hand.
  private async setOwed(
    connection: PoolConnection,
    userId: string,
    cardId: string,
    previous: number,
    nextCents: number,
    reason: string,
  ): Promise<void> {
    const next = nextCents / 100;
    await connection.query('UPDATE credit_cards SET amount_owed = ? WHERE id = ?', [next, cardId]);
    await connection.query(
      `INSERT INTO finance_adjustments (id, user_id, target, target_id, previous_amount, new_amount, difference, reason)
       VALUES (?, ?, 'credit_card', ?, ?, ?, ?, ?)`,
      [randomUUID(), userId, cardId, previous, next, (nextCents - toCents(previous)) / 100, reason],
    );
  }
}

function toPlan(row: PlanRow): CardInstallmentPlan {
  return {
    id: row.id,
    userId: row.user_id,
    cardId: row.card_id,
    name: row.name,
    totalAmount: row.total_amount,
    months: row.months,
    paidCount: row.paid_count,
    purchaseDate: row.purchase_date,
    firstDueDate: row.first_due_date,
    addedToBalance: Boolean(row.added_to_balance),
  };
}
