import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DATA_TABLES, EXCLUDED_COLUMNS, EXCLUDED_TABLES } from './data-transfer-tables';

const SQL_DIR = path.join(__dirname, '../../../../sql');

// The schema as the migrations leave it: tables, their columns and foreign keys.
function readSchema() {
  const tables = new Map<string, Set<string>>();
  const foreignKeys: { table: string; column: string; target: string }[] = [];
  const files = readdirSync(SQL_DIR)
    .filter((file) => /^0\d\d_.*\.sql$/.test(file) && !file.includes('rollback'))
    .sort();
  for (const file of files) {
    const sql = readFileSync(path.join(SQL_DIR, file), 'utf8').replace(/--.*$/gm, '');
    for (const match of sql.matchAll(/CREATE TABLE (?:IF NOT EXISTS )?(\w+)\s*\(([\s\S]*?)\)\s*ENGINE/g)) {
      const [, table, body] = match as unknown as [string, string, string];
      const columns = tables.get(table) ?? new Set<string>();
      for (const line of body.split('\n')) {
        const column = /^\s*([a-z0-9_]+)\s+(CHAR|VARCHAR|INT|INTEGER|SMALLINT|TINYINT|DECIMAL|DOUBLE|DATE|DATETIME|TIME|TEXT|ENUM|JSON|BOOLEAN)\b/i.exec(line);
        if (column) columns.add(column[1]!);
      }
      tables.set(table, columns);
      for (const fk of body.matchAll(/FOREIGN KEY \((\w+)[^)]*\)\s*REFERENCES (\w+)/g)) {
        foreignKeys.push({ table, column: fk[1]!, target: fk[2]! });
      }
    }
    // An ALTER kept in a quoted string writes its own quotes twice.
    for (const match of sql.matchAll(/ALTER TABLE (\w+)((?:[^;']|''[^']*'')*)/g)) {
      const [, table, body] = match as unknown as [string, string, string];
      const columns = tables.get(table)!;
      for (const added of body.matchAll(/ADD COLUMN (?:IF NOT EXISTS )?(\w+)/g)) columns.add(added[1]!);
      for (const dropped of body.matchAll(/DROP COLUMN (?:IF EXISTS )?(\w+)/g)) columns.delete(dropped[1]!);
      for (const fk of body.matchAll(/FOREIGN KEY \((\w+)[^)]*\)\s*REFERENCES (\w+)/g)) {
        foreignKeys.push({ table, column: fk[1]!, target: fk[2]! });
      }
    }
  }
  return { tables, foreignKeys };
}

const schema = readSchema();
const spec = new Map(DATA_TABLES.map((table) => [table.name, table]));

describe('data transfer whitelist', () => {
  it('reads the schema of the migrations', () => {
    expect(schema.tables.size).toBeGreaterThan(40);
    expect(schema.tables.get('workout_exercises')).toContain('set_weights');
    expect(schema.tables.get('daily_expenses')).toContain('category_id');
  });

  it('exports or explicitly excludes every table', () => {
    const covered = [...spec.keys(), ...Object.keys(EXCLUDED_TABLES)];
    expect([...schema.tables.keys()].filter((table) => !covered.includes(table))).toEqual([]);
    expect(covered.filter((table) => !schema.tables.has(table))).toEqual([]);
    expect(new Set(covered).size).toBe(covered.length);
  });

  it('exports or explicitly excludes every column of an exported table', () => {
    const forgotten: string[] = [];
    for (const table of DATA_TABLES) {
      for (const column of schema.tables.get(table.name) ?? []) {
        const covered = column === 'user_id' || column in table.columns || EXCLUDED_COLUMNS.includes(`${table.name}.${column}`);
        if (!covered) forgotten.push(`${table.name}.${column}`);
      }
      for (const column of Object.keys(table.columns)) {
        expect(schema.tables.get(table.name), `${table.name}.${column}`).toContain(column);
      }
    }
    expect(forgotten).toEqual([]);
  });

  it('checks every foreign key, against a table written earlier', () => {
    const order = DATA_TABLES.map((table) => table.name);
    for (const { table, column, target } of schema.foreignKeys) {
      const owner = spec.get(table);
      if (!owner || column === 'user_id') continue;
      const declared = owner.columns[column];
      expect(declared?.ref, `${table}.${column}`).toBe(target);
      expect(order.indexOf(target)).toBeLessThan(order.indexOf(table));
    }
  });

  it('holds no credential', () => {
    const columns = DATA_TABLES.flatMap((table) => Object.keys(table.columns));
    expect(columns.filter((column) => /password|token|google_id|hash|secret|idempotency|user_id/.test(column))).toEqual([]);
  });
});
