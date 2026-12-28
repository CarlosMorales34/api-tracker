import { describe, expect, it } from 'vitest';
import {
  DataRow,
  DataTransferRepository,
  DataTransferSession,
  RowScope,
} from '../../../domain/repositories/data-transfer.repository';
import { parseImportFile } from '../../../presentation/validators/data-transfer.validators';
import { DATA_TABLES } from './data-transfer-tables';
import { ExportUserDataUseCase } from './export-user-data.use-case';
import { ImportUserDataUseCase } from './import-user-data.use-case';

type Db = Record<string, DataRow[]>;

// In-memory stand-in: ownership follows the same scope chain as the SQL, and
// nothing is kept when the transaction throws.
class FakeRepository implements DataTransferRepository {
  db: Db = {};

  constructor(private readonly missing: { tables?: string[]; columns?: string[] } = {}) {}

  seed(table: string, ...rows: DataRow[]): void {
    (this.db[table] ??= []).push(...rows);
  }

  async transaction<T>(work: (session: DataTransferSession) => Promise<T>): Promise<T> {
    const db: Db = structuredClone(this.db);
    const owns = (scope: RowScope, userId: string, row: DataRow): boolean => {
      if (!scope.parent) return row.user_id === userId;
      const parent = scope.parent;
      return (db[parent.table] ?? []).some((p) => p.id === row[parent.column] && owns(parent, userId, p));
    };
    const mine = (scope: RowScope, userId: string) => (db[scope.table] ?? []).filter((row) => owns(scope, userId, row));
    const session: DataTransferSession = {
      columns: async () =>
        new Map(
          DATA_TABLES.filter((t) => !this.missing.tables?.includes(t.name)).map((t) => [
            t.name,
            new Set(Object.keys(t.columns).filter((c) => !this.missing.columns?.includes(`${t.name}.${c}`))),
          ]),
        ),
      selectOwned: async (scope, userId, columns) =>
        mine(scope, userId).map((row) => Object.fromEntries(columns.map((c) => [c, row[c] ?? null]))),
      ownedIds: async (scope, userId) => new Set(mine(scope, userId).map((row) => String(row.id))),
      existingIds: async (table, ids) =>
        new Set((db[table] ?? []).map((row) => String(row.id)).filter((id) => ids.includes(id))),
      findByKey: async (scope, userId, key) =>
        mine(scope, userId).find((row) => Object.entries(key).every(([c, v]) => row[c] === v)) ?? null,
      insert: async (table, rows) => {
        (db[table] ??= []).push(...rows.map((row) => ({ ...row })));
      },
    };
    const result = await work(session);
    this.db = db;
    return result;
  }
}

const ana = 'user-ana';
const beto = 'user-beto';

const file = (tables: Db) => parseImportFile({ app: 'vitalis', version: 1, tables });
const importInto = (repo: FakeRepository, userId: string, tables: Db) =>
  new ImportUserDataUseCase(repo).execute(userId, file(tables));
const exportFor = (repo: FakeRepository, userId: string) => new ExportUserDataUseCase(repo).execute(userId);

const category = { id: 'cat-1', name: 'Estudios', color: '#112233', sort_order: 0, created_at: '2026-01-01 10:00:00' };
const activity = { id: 'act-1', category_id: 'cat-1', name: 'Lectura', sort_order: 0, created_at: '2026-01-01 10:00:00' };
const log = { id: 'log-1', activity_id: 'act-1', log_date: '2026-12-27', hours: '1.50', note: null };
const time = { id: 'time-1', activity_log_id: 'log-1', start_time: '08:00:00', end_time: '09:30:00', sort_order: 0 };
const expense = { id: 'exp-1', name: 'Café', amount: '45.10', expense_date: '2026-12-27' };

const account: Db = {
  activity_categories: [category],
  activities: [activity],
  activity_logs: [log],
  activity_log_times: [time],
  daily_expenses: [expense],
};

function seededAccount(repo: FakeRepository, userId: string): void {
  repo.seed('activity_categories', { ...category, user_id: userId });
  repo.seed('activities', activity);
  repo.seed('activity_logs', log);
  repo.seed('activity_log_times', time);
  repo.seed('daily_expenses', { ...expense, user_id: userId, category_id: null });
}

describe('export', () => {
  it('holds only the rows of the user, without user ids, with money as written', async () => {
    const repo = new FakeRepository();
    seededAccount(repo, ana);
    repo.seed('daily_expenses', { ...expense, id: 'exp-beto', user_id: beto });
    repo.seed('activity_categories', { ...category, id: 'cat-beto', user_id: beto });
    repo.seed('activities', { ...activity, id: 'act-beto', category_id: 'cat-beto' });

    const data = await exportFor(repo, ana);

    expect(data).toMatchObject({ app: 'vitalis', version: 1 });
    expect(data.tables.activities?.map((row) => row.id)).toEqual(['act-1']);
    expect(data.tables.daily_expenses).toEqual([expect.objectContaining({ id: 'exp-1', amount: '45.10' })]);
    expect(JSON.stringify(data)).not.toContain('user_id');
    expect(JSON.stringify(data)).not.toContain('beto');
    expect(Object.keys(data.tables)).not.toContain('users');
    expect(Object.keys(data.tables)).not.toContain('idempotency_keys');
  });

  it('leaves out an optional link to a record that is not the user own', async () => {
    const repo = new FakeRepository();
    repo.seed('expense_categories', { id: 'ec-beto', user_id: beto, name: 'Beto' });
    repo.seed('daily_expenses', { ...expense, user_id: ana, category_id: 'ec-beto' });
    const data = await exportFor(repo, ana);
    expect(data.tables.daily_expenses?.[0]?.category_id).toBeNull();
  });
});

describe('import', () => {
  it('restores an export into an empty account, and importing it again adds nothing', async () => {
    const source = new FakeRepository();
    seededAccount(source, ana);
    const data = await exportFor(source, ana);
    const target = new FakeRepository();

    const first = await importInto(target, beto, data.tables);
    const second = await importInto(target, beto, data.tables);

    expect(first).toMatchObject({ added: 5, skipped: 0 });
    expect(second).toMatchObject({ added: 0, skipped: 5 });
    expect((await exportFor(target, beto)).tables).toEqual(data.tables);
  });

  it('always writes the authenticated user as owner, whatever the file says', async () => {
    const repo = new FakeRepository();
    await importInto(repo, ana, { daily_expenses: [{ ...expense, user_id: beto }] });
    expect(repo.db.daily_expenses).toEqual([expect.objectContaining({ user_id: ana })]);
  });

  it('gives a new id to a row whose id belongs to another account, and never links to it', async () => {
    const repo = new FakeRepository();
    seededAccount(repo, beto);
    const before = structuredClone(repo.db);

    const first = await importInto(repo, ana, account);
    const second = await importInto(repo, ana, account);

    expect(first.added).toBe(5);
    expect(second.added).toBe(0);
    for (const [table, rows] of Object.entries(before)) expect(repo.db[table]).toEqual(expect.arrayContaining(rows));
    const mine = (await exportFor(repo, ana)).tables;
    expect(mine.activity_categories?.[0]?.id).not.toBe('cat-1');
    expect(mine.activities?.[0]?.category_id).toBe(mine.activity_categories?.[0]?.id);
    expect(mine.activity_logs?.[0]?.activity_id).toBe(mine.activities?.[0]?.id);
    expect(mine.activity_log_times?.[0]?.activity_log_id).toBe(mine.activity_logs?.[0]?.id);
  });

  it('rejects the whole file when a row points to a parent the user does not own', async () => {
    const repo = new FakeRepository();
    seededAccount(repo, beto);
    const before = structuredClone(repo.db);

    await expect(
      importInto(repo, ana, {
        daily_expenses: [{ ...expense, id: 'exp-new' }],
        activities: [{ ...activity, id: 'act-new', category_id: 'cat-1' }],
      }),
    ).rejects.toThrow(/activities/);
    expect(repo.db).toEqual(before);
  });

  it('attaches a new child to a parent the user already has', async () => {
    const repo = new FakeRepository();
    seededAccount(repo, ana);
    await importInto(repo, ana, { activities: [{ ...activity, id: 'act-2', name: 'Correr' }] });
    expect(repo.db.activities?.map((row) => row.id)).toEqual(['act-1', 'act-2']);
  });

  it('never overwrites a day already logged, nor adds times to it', async () => {
    const repo = new FakeRepository();
    seededAccount(repo, ana);
    const before = structuredClone(repo.db);

    const report = await importInto(repo, ana, {
      activity_logs: [{ ...log, id: 'log-other', hours: '5.00' }],
      activity_log_times: [{ ...time, id: 'time-other', activity_log_id: 'log-other' }],
      daily_expenses: [{ ...expense, amount: '999.00' }],
    });

    expect(report).toMatchObject({ added: 0, skipped: 3 });
    expect(repo.db).toEqual(before);
  });

  it('does not add times to a log that was already there under the same id', async () => {
    const repo = new FakeRepository();
    seededAccount(repo, ana);
    const report = await importInto(repo, ana, {
      activity_logs: [log],
      activity_log_times: [{ ...time, id: 'time-replaced' }],
    });
    expect(report.added).toBe(0);
    expect(repo.db.activity_log_times).toHaveLength(1);
  });

  it('keeps a single active body goal', async () => {
    const repo = new FakeRepository();
    const goal = { goal_type: 'lose', start_weight_kg: '80.00', start_date: '2026-01-01', is_active: 1 };
    repo.seed('body_goals', { ...goal, id: 'goal-now', user_id: ana });
    await importInto(repo, ana, { body_goals: [{ ...goal, id: 'goal-old' }] });
    expect(repo.db.body_goals?.map((row) => [row.id, row.is_active])).toEqual([
      ['goal-now', 1],
      ['goal-old', 0],
    ]);
  });
});

describe('before migrations 041-043', () => {
  const missing = { tables: ['expense_categories', 'credit_card_installments'], columns: ['daily_expenses.category_id'] };

  it('exports and imports what exists', async () => {
    const repo = new FakeRepository(missing);
    seededAccount(repo, ana);
    const data = await exportFor(repo, ana);
    expect(data.tables.expense_categories).toBeUndefined();
    expect(data.tables.daily_expenses?.[0]).not.toHaveProperty('category_id');

    const target = new FakeRepository(missing);
    const report = await importInto(target, ana, { daily_expenses: [{ ...expense, category_id: null }] });
    expect(report.added).toBe(1);
    expect(target.db.daily_expenses?.[0]).not.toHaveProperty('category_id');
  });

  it('rejects the whole file rather than dropping something it cannot store', async () => {
    const repo = new FakeRepository(missing);
    await expect(
      importInto(repo, ana, { daily_expenses: [expense], expense_categories: [{ id: 'ec-1', name: 'Comida' }] }),
    ).rejects.toThrow(/migración/);
    await expect(importInto(repo, ana, { daily_expenses: [{ ...expense, category_id: 'ec-1' }] })).rejects.toThrow(/migración/);
    expect(repo.db).toEqual({});
  });
});

describe('file validation', () => {
  const bad = (row: DataRow) => () => file({ daily_expenses: [row] });

  it('only accepts a vitalis export', () => {
    for (const body of [null, [], {}, { app: 'other', version: 1, tables: {} }, { app: 'vitalis', version: 2, tables: {} }]) {
      expect(() => parseImportFile(body)).toThrow();
    }
  });

  it('only accepts known tables and columns', () => {
    expect(() => file({ users: [{ id: 'u' }] })).toThrow(/users/);
    expect(() => file({ idempotency_keys: [] })).toThrow(/idempotency_keys/);
    expect(() => file({ constructor: [] })).toThrow();
    expect(bad({ ...expense, password_hash: 'x' })).toThrow(/password_hash/);
    expect(bad(JSON.parse('{"__proto__": 1, "id": "a"}') as DataRow)).toThrow();
  });

  it('checks every value', () => {
    expect(bad({ ...expense, amount: '45.105' })).toThrow(/amount/);
    expect(bad({ ...expense, amount: 45.1 })).toThrow(/amount/);
    expect(bad({ ...expense, amount: '123456789.00' })).toThrow(/amount/);
    expect(bad({ ...expense, expense_date: '2026-02-30' })).toThrow(/expense_date/);
    expect(bad({ ...expense, name: 'x'.repeat(151) })).toThrow(/name/);
    expect(bad({ ...expense, name: null })).toThrow(/name/);
    expect(bad({ ...expense, id: "1' OR '1'='1" })).toThrow(/id/);
    expect(bad({ id: 'exp-1' })).toThrow(/name/);
    const exercise = { id: 'e', workout_id: 'w', name: 'Sentadilla', reps: '{"a":1}' };
    expect(() => file({ workout_exercises: [exercise] })).toThrow(/reps/);
  });

  it('rejects a repeated id', () => {
    expect(() => file({ daily_expenses: [expense, expense] })).toThrow(/repetido/);
  });
});
