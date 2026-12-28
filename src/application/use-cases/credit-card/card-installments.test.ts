import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CreditCard } from '../../../domain/entities/credit-card.entity';
import { MysqlCardInstallmentRepository } from '../../../infrastructure/database/mysql/repositories/mysql-card-installment.repository';
import { CreateCardInstallmentUseCase } from './create-card-installment.use-case';
import { DeleteCardInstallmentUseCase } from './delete-card-installment.use-case';
import { ListCardInstallmentsUseCase } from './list-card-installments.use-case';
import { PayCardInstallmentUseCase } from './pay-card-installment.use-case';

// In-memory stand-in for the MySQL pool: writes apply on commit only.
function fakeDatabase(owed = 500) {
  const state = { wallet: 5000, owed, plans: [] as any[], adjustments: 0 };
  let failOn: string | null = null;
  const run = (sql: string, params: any[], write: (apply: () => void) => void): any => {
    if (failOn && sql.startsWith(failOn)) throw new Error('boom');
    if (sql.startsWith('SELECT 1 FROM credit_card_installments')) return [[]];
    if (sql.startsWith('SELECT amount_owed FROM credit_cards')) {
      return [params[0] === 'visa' && params[1] === 'u' ? [{ amount_owed: state.owed }] : []];
    }
    if (sql.startsWith('SELECT card_id FROM credit_card_installments') || sql.startsWith('SELECT * FROM credit_card_installments WHERE id')) {
      return [state.plans.filter((p) => p.id === params[0] && p.user_id === params[1])];
    }
    if (sql.startsWith('SELECT * FROM credit_card_installments')) {
      return [state.plans.filter((p) => p.user_id === params[0] && (params[1] === undefined || p.card_id === params[1]))];
    }
    if (sql.startsWith('UPDATE credit_cards SET amount_owed')) write(() => (state.owed = params[0]));
    else if (sql.startsWith('INSERT INTO finance_adjustments')) write(() => (state.adjustments += 1));
    else if (sql.startsWith('INSERT INTO user_finance_settings')) write(() => (state.wallet += params[1]));
    else if (sql.startsWith('UPDATE credit_card_installments SET paid_count')) {
      write(() => (state.plans.find((p) => p.id === params[1]).paid_count = params[0]));
    } else if (sql.startsWith('DELETE FROM credit_card_installments')) {
      write(() => (state.plans = state.plans.filter((p) => p.id !== params[0])));
    } else if (sql.startsWith('INSERT INTO credit_card_installments')) {
      const [id, user_id, card_id, name, total_amount, months, paid_count, purchase_date, first_due_date, added_to_balance] = params;
      write(() =>
        state.plans.push({ id, user_id, card_id, name, total_amount, months, paid_count, purchase_date, first_due_date, added_to_balance }),
      );
    } else throw new Error(`unexpected SQL: ${sql}`);
    return [{}];
  };
  const pool = {
    query: async (sql: string, params: any[]) => run(sql, params, (apply) => apply()),
    getConnection: async () => {
      let staged: Array<() => void> = [];
      return {
        beginTransaction: async () => {
          staged = [];
        },
        query: async (sql: string, params: any[]) => run(sql, params, (apply) => staged.push(apply)),
        commit: async () => staged.forEach((apply) => apply()),
        rollback: async () => {
          staged = [];
        },
        release: () => {},
      };
    },
  } as any;
  return { pool, state, failOn: (prefix: string | null) => (failOn = prefix) };
}

function setup(owed?: number) {
  const db = fakeDatabase(owed);
  const repository = new MysqlCardInstallmentRepository(db.pool);
  const visa = CreditCard.fromPersistence({ id: 'visa', userId: 'u', name: 'Visa', creditLimit: 20000, dueDay: 25, cutOffDay: 5, amountOwed: db.state.owed });
  const cards = { findById: async (id: string) => (id === 'visa' ? visa : null) } as any;
  return {
    db,
    create: new CreateCardInstallmentUseCase(cards, repository),
    list: new ListCardInstallmentsUseCase({ findAllByUserId: async () => [visa] } as any, repository),
    pay: new PayCardInstallmentUseCase(repository),
    remove: new DeleteCardInstallmentUseCase(repository),
  };
}

const purchase = { name: 'Laptop', totalAmount: 1000, months: 3, purchaseDate: '2026-12-10' };

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-28T18:00:00Z'));
});
afterEach(() => vi.useRealTimers());

describe('months without interest', () => {
  it('a new purchase is added to what the card owes and shows its monthly figures', async () => {
    const { db, create, list } = setup();

    await create.execute('u', 'visa', purchase);
    const { available, purchases } = await list.execute('u');

    expect(db.state.owed).toBe(1500);
    expect(db.state.adjustments).toBe(1);
    expect(available).toBe(true);
    expect(purchases[0]).toMatchObject({
      cardId: 'visa',
      nextNumber: 1,
      nextAmount: 333.34,
      nextDueDate: '2027-01-25',
      remainingMonths: 3,
      remainingAmount: 1000,
    });
  });

  it('only what is left to pay is added for a purchase already running', async () => {
    const { db, create } = setup();

    await create.execute('u', 'visa', { ...purchase, paidInstallments: 1 });

    expect(db.state.owed).toBe(1166.66);
  });

  it('a purchase already inside the balance does not raise it', async () => {
    const { db, create } = setup(1200);

    await create.execute('u', 'visa', { ...purchase, alreadyInBalance: true });

    expect(db.state).toMatchObject({ owed: 1200, adjustments: 0 });
    expect(db.state.plans).toHaveLength(1);
  });

  it('rejects "already included" when the balance cannot hold it', async () => {
    const { db, create } = setup(1500);
    await create.execute('u', 'visa', { ...purchase, alreadyInBalance: true });

    await expect(create.execute('u', 'visa', { ...purchase, alreadyInBalance: true })).rejects.toThrow(/Por pagar/);
    expect(db.state.plans).toHaveLength(1);
  });

  it.each([
    [{ ...purchase, months: 1 }],
    [{ ...purchase, paidInstallments: 3 }],
    [{ ...purchase, totalAmount: 10.005 }],
    [{ ...purchase, purchaseDate: '2026-12-29' }],
  ])('rejects an invalid purchase %o', async (input) => {
    const { db, create } = setup();

    await expect(create.execute('u', 'visa', input)).rejects.toThrow();
    expect(db.state.plans).toEqual([]);
  });

  it('cannot use another user\'s card', async () => {
    const { db, create } = setup();

    await expect(create.execute('other', 'visa', purchase)).rejects.toThrow(/not found/i);
    expect(db.state.plans).toEqual([]);
  });

  it('paying lowers the card and the wallet once, also on a retry', async () => {
    const { db, create, pay, list } = setup();
    await create.execute('u', 'visa', purchase);
    const id = db.state.plans[0].id;

    expect(await pay.execute('u', id, 1, true)).toEqual({ alreadyPaid: false });
    expect(await pay.execute('u', id, 1, true)).toEqual({ alreadyPaid: true });

    expect(db.state).toMatchObject({ owed: 1166.66, wallet: 4666.66 });
    expect((await list.execute('u')).purchases[0]).toMatchObject({ nextNumber: 2, remainingMonths: 2, remainingAmount: 666.66 });
  });

  it('marking it as already paid moves no money', async () => {
    const { db, create, pay } = setup();
    await create.execute('u', 'visa', purchase);

    await pay.execute('u', db.state.plans[0].id, 1, false);

    expect(db.state).toMatchObject({ owed: 1500, wallet: 5000 });
    expect(db.state.plans[0].paid_count).toBe(1);
  });

  it('writes nothing when the wallet update fails', async () => {
    const { db, create, pay } = setup();
    await create.execute('u', 'visa', purchase);
    db.failOn('INSERT INTO user_finance_settings');

    await expect(pay.execute('u', db.state.plans[0].id, 1, true)).rejects.toThrow('boom');

    expect(db.state).toMatchObject({ owed: 1500, wallet: 5000 });
    expect(db.state.plans[0].paid_count).toBe(0);
  });

  it('rejects skipping an installment and another user', async () => {
    const { db, create, pay } = setup();
    await create.execute('u', 'visa', purchase);
    const id = db.state.plans[0].id;

    await expect(pay.execute('u', id, 2, true)).rejects.toThrow(/mensualidad/);
    await expect(pay.execute('other', id, 1, true)).rejects.toThrow(/not found/i);
    expect(db.state.wallet).toBe(5000);
  });

  it('deleting a purchase takes back what was added and still unpaid', async () => {
    const { db, create, pay, remove } = setup();
    await create.execute('u', 'visa', purchase);
    const id = db.state.plans[0].id;
    await pay.execute('u', id, 1, true);

    await remove.execute('u', id);

    expect(db.state).toMatchObject({ owed: 500, wallet: 4666.66, plans: [] });
  });

  it('works without the migration: no purchases, and creating says why', async () => {
    const repository = new MysqlCardInstallmentRepository({
      query: async () => {
        throw Object.assign(new Error("Table doesn't exist"), { code: 'ER_NO_SUCH_TABLE' });
      },
    } as any);

    expect(await repository.findAllByUserId('u')).toEqual([]);
    expect(await repository.isAvailable()).toBe(false);
  });
});
