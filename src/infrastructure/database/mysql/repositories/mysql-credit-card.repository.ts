import { randomUUID } from 'node:crypto';
import { Pool, RowDataPacket } from 'mysql2/promise';
import { CreditCard } from '../../../../domain/entities/credit-card.entity';
import { FinanceAdjustment } from '../../../../domain/entities/finance-adjustment.entity';
import { CreditCardRepository } from '../../../../domain/repositories/credit-card.repository';
import { DomainError, NotFoundError } from '../../../../domain/errors/domain.error';

interface CreditCardRow extends RowDataPacket {
  id: string;
  user_id: string;
  name: string;
  credit_limit: number;
  due_day: number;
  // Absent until migration 043.
  cut_off_day?: number | null;
  amount_owed: number;
}

interface MysqlError extends Error {
  code?: string;
}

export class MysqlCreditCardRepository implements CreditCardRepository {
  constructor(private readonly pool: Pool) {}

  async save(card: CreditCard): Promise<void> {
    // The cut-off column is only named when there is a value for it, so cards
    // keep working before migration 043.
    const cutOff = card.cutOffDay ?? null;
    await this.writeCard(
      `INSERT INTO credit_cards (id, user_id, name, credit_limit, due_day, amount_owed${cutOff === null ? '' : ', cut_off_day'})
       VALUES (?, ?, ?, ?, ?, ?${cutOff === null ? '' : ', ?'})`,
      [card.id, card.userId, card.name, card.creditLimit, card.dueDay, card.amountOwed, ...(cutOff === null ? [] : [cutOff])],
    );
  }

  // Never writes amount_owed: that goes through reconcileAmountOwed or an
  // installment, and a stale copy here would undo them.
  async update(card: CreditCard): Promise<void> {
    const cutOff = card.cutOffDay;
    await this.writeCard(
      `UPDATE credit_cards SET name = ?, credit_limit = ?, due_day = ?${cutOff === undefined ? '' : ', cut_off_day = ?'}
       WHERE id = ? AND user_id = ?`,
      [card.name, card.creditLimit, card.dueDay, ...(cutOff === undefined ? [] : [cutOff]), card.id, card.userId],
    );
  }

  private async writeCard(sql: string, params: unknown[]): Promise<void> {
    try {
      await this.pool.query(sql, params);
    } catch (error) {
      if ((error as MysqlError).code === 'ER_BAD_FIELD_ERROR') {
        throw new DomainError('El día de corte aún no está disponible: falta la migración 043');
      }
      throw error;
    }
  }

  async findById(id: string): Promise<CreditCard | null> {
    const [rows] = await this.pool.query<CreditCardRow[]>('SELECT * FROM credit_cards WHERE id = ? LIMIT 1', [id]);
    const [row] = rows;
    return row ? this.toEntity(row) : null;
  }

  async findAllByUserId(userId: string): Promise<CreditCard[]> {
    const [rows] = await this.pool.query<CreditCardRow[]>(
      'SELECT * FROM credit_cards WHERE user_id = ? ORDER BY created_at ASC',
      [userId],
    );
    return rows.map((row) => this.toEntity(row));
  }

  async deleteById(id: string): Promise<void> {
    await this.pool.query('DELETE FROM credit_cards WHERE id = ?', [id]);
  }

  async reconcileAmountOwed(
    userId: string,
    cardId: string,
    newAmountOwed: number,
    reason: string | null,
  ): Promise<{ card: CreditCard; adjustment: FinanceAdjustment }> {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      const [rows] = await connection.query<CreditCardRow[]>(
        'SELECT * FROM credit_cards WHERE id = ? AND user_id = ? LIMIT 1 FOR UPDATE',
        [cardId, userId],
      );
      const [row] = rows;
      if (!row) throw new NotFoundError('CreditCard', cardId);

      const previousAmount = row.amount_owed;
      const difference = Math.round((newAmountOwed - previousAmount) * 100) / 100;
      const adjustmentId = randomUUID();

      await connection.query('UPDATE credit_cards SET amount_owed = ? WHERE id = ?', [newAmountOwed, cardId]);
      await connection.query(
        `INSERT INTO finance_adjustments (id, user_id, target, target_id, previous_amount, new_amount, difference, reason)
         VALUES (?, ?, 'credit_card', ?, ?, ?, ?, ?)`,
        [adjustmentId, userId, cardId, previousAmount, newAmountOwed, difference, reason],
      );
      await connection.commit();

      return {
        card: this.toEntity({ ...row, amount_owed: newAmountOwed }),
        adjustment: {
          id: adjustmentId,
          target: 'credit_card',
          targetId: cardId,
          previousAmount,
          newAmount: newAmountOwed,
          difference,
          reason,
          createdAt: new Date(),
        },
      };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  private toEntity(row: CreditCardRow): CreditCard {
    return CreditCard.fromPersistence({
      id: row.id,
      userId: row.user_id,
      name: row.name,
      creditLimit: row.credit_limit,
      dueDay: row.due_day,
      cutOffDay: row.cut_off_day,
      amountOwed: row.amount_owed,
    });
  }
}
