import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CreditCard } from '../../../domain/entities/credit-card.entity';
import { FixedMonthlyExpense } from '../../../domain/entities/fixed-monthly-expense.entity';
import { MoneyEntry } from '../../../domain/entities/money-entry.entity';
import { CardInstallmentPlan } from '../../../domain/entities/card-installment.entity';
import { IncomeDismissal, IncomeRecord } from '../../../domain/repositories/finance-income-confirmation.repository';
import { MysqlFinanceIncomeConfirmationRepository } from '../../../infrastructure/database/mysql/repositories/mysql-finance-income-confirmation.repository';
import { ConfirmExpectedIncomeUseCase } from './confirm-expected-income.use-case';
import { GetFinanceOutlookUseCase } from './get-finance-outlook.use-case';

const salary: IncomeRecord = {
  name: 'Sueldo',
  amount: 14000,
  currency: 'MXN',
  recurrence: 'semimonthly',
  weekStartDate: '2026-12-12',
  confirmedDate: null,
  createdAt: 1,
};

function fixed(id: string, amount: number, dayOfMonth: number | null) {
  return FixedMonthlyExpense.fromPersistence({ id, userId: 'u', name: id, amount, dayOfMonth, description: null });
}

function card(id: string, amountOwed: number, dueDay: number) {
  return CreditCard.fromPersistence({ id, userId: 'u', name: id, creditLimit: 50000, dueDay, amountOwed });
}

interface World {
  available?: boolean;
  wallet?: number | null;
  records?: IncomeRecord[];
  fixed?: FixedMonthlyExpense[];
  cards?: CreditCard[];
  charged?: string[]; // `${expenseId}:${YYYY-MM}`
  plans?: CardInstallmentPlan[];
  dismissals?: IncomeDismissal[];
}

function outlook(world: World = {}) {
  const wallet = world.wallet === undefined ? 5000 : world.wallet;
  return new GetFinanceOutlookUseCase(
    {
      isAvailable: async () => world.available ?? true,
      findIncomeRecords: async () => world.records ?? [salary],
      findConfirmedOccurrences: async () => [],
      findDismissals: async () => world.dismissals ?? [],
    } as any,
    {
      find: async () =>
        wallet === null ? null : { debtTotal: 9000, currency: 'MXN', week1AnchorDate: null, walletBalance: wallet },
    } as any,
    { findAllByUserId: async () => world.fixed ?? [] } as any,
    { hasChargeInMonth: async (id: string, date: string) => (world.charged ?? []).includes(`${id}:${date.slice(0, 7)}`) } as any,
    { findAllByUserId: async () => world.cards ?? [] } as any,
    { execute: async () => {} } as any,
    { findAllByUserId: async () => world.plans ?? [] } as any,
  ).execute('u');
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-24T18:00:00Z'));
});
afterEach(() => vi.useRealTimers());

describe('GetFinanceOutlookUseCase', () => {
  it('available = wallet minus commitments due before the next income, total and per day', async () => {
    const result = await outlook({
      fixed: [fixed('rent', 3000, 28), fixed('phone', 500, 5), fixed('gym', 400, 10)],
      cards: [card('visa', 1000, 27), card('amex', 700, 5), card('paid', 0, 26)],
    });

    // Next income 2026-12-31 (7 days). Only rent (12-28) and visa (12-27) fall before it.
    expect(result.commitments).toEqual([
      { type: 'credit_card', id: 'visa', name: 'visa', amount: 1000, date: '2026-12-27' },
      { type: 'fixed_expense', id: 'rent', name: 'rent', amount: 3000, date: '2026-12-28' },
    ]);
    expect(result).toMatchObject({
      status: 'ready',
      walletBalance: 5000,
      daysUntilNextIncome: 7,
      available: 1000,
      perDay: 142.86,
      missing: [],
    });
  });

  it('subtracts an overdue manual payment until it is paid or skipped', async () => {
    const rent = FixedMonthlyExpense.fromPersistence({
      id: 'rent', userId: 'u', name: 'rent', amount: 3000, dayOfMonth: 1, description: null,
      frequency: 'monthly', startDate: '2026-12-01', chargeMode: 'manual',
    });

    const pending = await outlook({ fixed: [rent] });
    expect(pending.commitments).toMatchObject([{ id: 'rent', date: '2026-12-01', amount: 3000 }]);
    expect(pending.available).toBe(2000);

    expect((await outlook({ fixed: [rent], charged: ['rent:2026-12'] })).available).toBe(5000);
  });

  it('owes an expense switched to manual only from the month of the switch', async () => {
    const switched = (startDate: string | null, manualSince: string) =>
      FixedMonthlyExpense.fromPersistence({
        id: 'rent', userId: 'u', name: 'rent', amount: 100, dayOfMonth: 5, description: null,
        startDate, chargeMode: 'manual', manualSince,
      });
    const due = async (expense: FixedMonthlyExpense) => (await outlook({ fixed: [expense] })).commitments.map((c) => c.date);

    // Months before the switch are not owed; months after it are.
    expect(await due(switched('2026-06-10', '2026-12-01'))).toEqual(['2026-12-05']);
    expect(await due(switched(null, '2026-11-02'))).toEqual(['2026-11-05', '2026-12-05']);
  });

  it('a commitment due on the income day is not before it', async () => {
    const result = await outlook({ fixed: [fixed('rent', 3000, 31)] });

    expect(result.commitments).toEqual([]);
  });

  it('crosses the month and the year, and skips what is already charged', async () => {
    vi.setSystemTime(new Date('2026-12-31T18:00:00Z'));

    const result = await outlook({
      fixed: [fixed('water', 100, 5), fixed('moved', 900, 31)],
      charged: ['moved:2026-12'],
    });

    expect(result.nextIncome).toMatchObject({ date: '2027-01-15' });
    expect(result.commitments.map((c) => `${c.id}:${c.date}`)).toEqual(['water:2027-01-05']);
  });

  it('expected income is not added to the available money', async () => {
    vi.setSystemTime(new Date('2026-12-31T18:00:00Z'));

    const result = await outlook({});

    expect(result.pendingIncome).toHaveLength(1);
    expect(result.available).toBe(5000);
  });

  it.each([
    ['there is no recurring income', { records: [] }, /próximo ingreso/],
    ['the wallet was never captured', { wallet: null }, /cartera/],
    ['a recurring income uses another currency', { records: [{ ...salary, currency: 'USD' }] }, /moneda/],
    ['a fixed expense has no charge day', { fixed: [fixed('Seguro', 100, null)] }, /Seguro/],
  ])('is not computable when %s, and says what is missing', async (_label, world, message) => {
    const result = await outlook(world as World);

    expect(result.available).toBeNull();
    expect(result.perDay).toBeNull();
    expect(result.missing.join(' ')).toMatch(message);
  });

  it('reports itself unavailable when the migration has not run', async () => {
    const result = await outlook({ available: false });

    expect(result).toMatchObject({ status: 'unavailable', available: null, pendingIncome: [], commitments: [] });
  });
});

// 1200 pesos in 12 months, first installment due 2026-10-27.
function plan(overrides: Partial<CardInstallmentPlan> = {}): CardInstallmentPlan {
  return {
    id: 'p',
    userId: 'u',
    cardId: 'visa',
    name: 'Laptop',
    totalAmount: 1200,
    months: 12,
    paidCount: 2,
    purchaseDate: '2026-10-01',
    firstDueDate: '2026-10-27',
    addedToBalance: true,
    ...overrides,
  };
}

describe('GetFinanceOutlookUseCase with months without interest', () => {
  it('counts the installment due instead of the whole purchase', async () => {
    // Owes 1500: 500 of regular spending plus 1000 of installments left.
    const result = await outlook({ cards: [card('visa', 1500, 27)], plans: [plan()] });

    expect(result.commitments).toEqual([
      { type: 'credit_card', id: 'visa', name: 'visa', amount: 600, date: '2026-12-27', installmentsAmount: 100 },
    ]);
    expect(result.available).toBe(4400);
  });

  it('does not count a paid installment again', async () => {
    const result = await outlook({ cards: [card('visa', 1400, 27)], plans: [plan({ paidCount: 3 })] });

    // 1400 owed - 900 still in installments = 500; nothing else of the plan is due.
    expect(result.commitments[0]).toMatchObject({ amount: 500 });
    expect(result.commitments[0]!.installmentsAmount).toBeUndefined();
  });

  it('never commits more than what the card says is owed', async () => {
    const result = await outlook({ cards: [card('visa', 50, 27)], plans: [plan()] });

    expect(result.commitments[0]).toMatchObject({ amount: 50 });
  });

  it('keeps an overdue installment even when the next due date is after the income', async () => {
    // Card due on the 5th: after the 2026-12-31 income. The 12-05 installment was not marked paid.
    const result = await outlook({
      cards: [card('visa', 1500, 5)],
      plans: [plan({ firstDueDate: '2026-10-05' })],
    });

    expect(result.commitments).toEqual([
      { type: 'credit_card', id: 'visa', name: 'visa', amount: 100, date: '2026-12-24', installmentsAmount: 100 },
    ]);
  });
});

describe('dismissed income in the outlook', () => {
  it('is not pending and does not define the next income', async () => {
    vi.setSystemTime(new Date('2026-12-31T18:00:00Z'));

    const result = await outlook({
      dismissals: [{ seriesKey: 'sueldo', date: '2026-12-31', scope: 'series', createdAt: 100 }],
    });

    expect(result).toMatchObject({ pendingIncome: [], nextIncome: null, available: null });
  });
});

// In-memory stand-in for the MySQL pool: transactions, the UNIQUE key of
// finance_income_confirmations and the wallet update.
function fakeDatabase() {
  const state = { wallet: 1000, entries: [] as any[], confirmations: [] as any[] };
  let failWallet = false;
  // The UNIQUE key is taken at INSERT time, as InnoDB does, until rollback.
  const keys = new Set<string>();
  const pool = {
    getConnection: async () => {
      let staged: Array<() => void> = [];
      let owned: string[] = [];
      return {
        beginTransaction: async () => {
          staged = [];
          owned = [];
        },
        query: async (sql: string, params: any[]) => {
          if (sql.startsWith('INSERT INTO finance_entries')) {
            staged.push(() => state.entries.push(params));
          } else if (sql.startsWith('INSERT INTO finance_income_confirmations')) {
            const [userId, key, date] = params;
            const unique = [userId, key, date].join('|');
            if (keys.has(unique)) throw Object.assign(new Error('Duplicate entry'), { code: 'ER_DUP_ENTRY' });
            keys.add(unique);
            owned.push(unique);
            staged.push(() => state.confirmations.push([userId, key, date]));
          } else if (sql.startsWith('INSERT INTO user_finance_settings')) {
            if (failWallet) throw new Error('boom');
            staged.push(() => {
              state.wallet += params[1];
            });
          }
          return [{}];
        },
        commit: async () => staged.forEach((apply) => apply()),
        rollback: async () => {
          staged = [];
          owned.forEach((unique) => keys.delete(unique));
        },
        release: () => {},
      };
    },
  } as any;
  return { pool, state, failWallet: () => (failWallet = true) };
}

function confirmSetup(currency = 'MXN') {
  vi.setSystemTime(new Date('2026-12-31T18:00:00Z'));
  const db = fakeDatabase();
  const repository = new MysqlFinanceIncomeConfirmationRepository(db.pool);
  repository.isAvailable = async () => true;
  repository.findIncomeRecords = async () => [
    salary,
    ...db.state.entries.map((params) => ({ ...salary, weekStartDate: '2026-12-26', confirmedDate: '2026-12-31', createdAt: 2, amount: params[4] })),
  ];
  repository.findDismissals = async () => [];
  repository.findConfirmedOccurrences = async () => db.state.confirmations.map(([, seriesKey, date]) => ({ seriesKey, date }));
  repository.isConfirmed = async (_user, key, date) => db.state.confirmations.some(([, k, d]) => k === key && d === date);
  const useCase = new ConfirmExpectedIncomeUseCase(repository, {
    find: async () => ({ debtTotal: 0, currency, week1AnchorDate: null, walletBalance: db.state.wallet }),
  } as any);
  return { db, repository, useCase };
}

describe('ConfirmExpectedIncomeUseCase', () => {
  it('adds the income to the wallet once, with a double tap and a later retry', async () => {
    const { db, useCase } = confirmSetup();

    const [first, second] = await Promise.all([
      useCase.execute('u', 'sueldo', '2026-12-31'),
      useCase.execute('u', 'sueldo', '2026-12-31'),
    ]);
    const retry = await useCase.execute('u', 'sueldo', '2026-12-31');

    expect([first.alreadyConfirmed, second.alreadyConfirmed].sort()).toEqual([false, true]);
    expect(retry.alreadyConfirmed).toBe(true);
    expect(db.state.wallet).toBe(15000);
    expect(db.state.entries).toHaveLength(1);
    // id, user, type, name, amount, recurrence, week, currency
    expect(db.state.entries[0].slice(1)).toEqual(['u', 'income', 'Sueldo', 14000, 'semimonthly', '2026-12-26', 'MXN']);
  });

  it('writes nothing when the wallet update fails', async () => {
    const { db, useCase } = confirmSetup();
    db.failWallet();

    await expect(useCase.execute('u', 'sueldo', '2026-12-31')).rejects.toThrow('boom');

    expect(db.state).toMatchObject({ wallet: 1000, entries: [], confirmations: [] });
  });

  it('rejects a date that is not pending', async () => {
    const { db, useCase } = confirmSetup();

    await expect(useCase.execute('u', 'sueldo', '2027-01-15')).rejects.toThrow(/pendiente/);
    expect(db.state.wallet).toBe(1000);
  });

  it('rejects an income in a currency other than the wallet one', async () => {
    const { db, useCase } = confirmSetup('USD');

    await expect(useCase.execute('u', 'sueldo', '2026-12-31')).rejects.toThrow(/moneda/);
    expect(db.state.wallet).toBe(1000);
  });

  it('rejects when the migration has not run', async () => {
    const { repository, useCase } = confirmSetup();
    repository.isAvailable = async () => false;

    await expect(useCase.execute('u', 'sueldo', '2026-12-31')).rejects.toThrow(/migración/);
  });
});

describe('MysqlFinanceIncomeConfirmationRepository', () => {
  it('reports unavailable when the table does not exist, without failing', async () => {
    const repository = new MysqlFinanceIncomeConfirmationRepository({
      query: async () => {
        throw Object.assign(new Error("Table doesn't exist"), { code: 'ER_NO_SUCH_TABLE' });
      },
    } as any);

    expect(await repository.isAvailable()).toBe(false);
  });

  it('a duplicate occurrence returns false and leaves the wallet as it was', async () => {
    const db = fakeDatabase();
    const repository = new MysqlFinanceIncomeConfirmationRepository(db.pool);
    const entry = () =>
      MoneyEntry.create({
        id: 'e',
        userId: 'u',
        type: 'income',
        name: 'Sueldo',
        amount: 100,
        recurrence: 'semimonthly',
        weekStartDate: '2026-12-26',
        currency: 'MXN',
      });

    expect(await repository.confirm('u', 'sueldo', '2026-12-31', entry())).toBe(true);
    expect(await repository.confirm('u', 'sueldo', '2026-12-31', entry())).toBe(false);
    expect(db.state.wallet).toBe(1100);
  });
});
