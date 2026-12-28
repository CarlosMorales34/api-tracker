import { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise';
import { DomainError } from '../../../../domain/errors/domain.error';
import {
  DataRow,
  DataTransferRepository,
  DataTransferSession,
  RowScope,
} from '../../../../domain/repositories/data-transfer.repository';

const ID_CHUNK = 1000;
// Keeps one INSERT well under the smallest common max_allowed_packet.
const INSERT_ROWS = 500;
const INSERT_CHARS = 250_000;

// Errors caused by what the file says, not by the server.
const REJECTED_DATA = new Set([
  'ER_DUP_ENTRY',
  'ER_NO_REFERENCED_ROW',
  'ER_NO_REFERENCED_ROW_2',
  'ER_CONSTRAINT_FAILED',
  'ER_CHECK_CONSTRAINT_VIOLATED',
  'ER_DATA_TOO_LONG',
  'ER_WARN_DATA_OUT_OF_RANGE',
  'ER_TRUNCATED_WRONG_VALUE',
  'ER_TRUNCATED_WRONG_VALUE_FOR_FIELD',
  'WARN_DATA_TRUNCATED',
  'ER_BAD_NULL_ERROR',
]);

// Names come from the server's whitelist; this stops anything else regardless.
function quote(name: string): string {
  if (!/^[a-z0-9_]+$/.test(name)) throw new Error(`Invalid identifier: ${name}`);
  return `\`${name}\``;
}

// The single `?` is the user id.
function ownedBy(scope: RowScope): string {
  const { parent } = scope;
  if (!parent) return '`user_id` = ?';
  return `${quote(parent.column)} IN (SELECT \`id\` FROM ${quote(parent.table)} WHERE ${ownedBy(parent)})`;
}

class MysqlDataTransferSession implements DataTransferSession {
  constructor(private readonly connection: PoolConnection) {}

  async columns(): Promise<Map<string, Set<string>>> {
    const [rows] = await this.connection.query<RowDataPacket[]>(
      'SELECT TABLE_NAME AS table_name, COLUMN_NAME AS column_name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()',
    );
    const tables = new Map<string, Set<string>>();
    for (const row of rows) {
      const columns = tables.get(row.table_name) ?? new Set<string>();
      columns.add(row.column_name);
      tables.set(row.table_name, columns);
    }
    return tables;
  }

  async selectOwned(scope: RowScope, userId: string, columns: string[], textColumns: string[]): Promise<DataRow[]> {
    const select = columns.map((column) =>
      textColumns.includes(column) ? `CAST(${quote(column)} AS CHAR) AS ${quote(column)}` : quote(column),
    );
    const [rows] = await this.connection.query<RowDataPacket[]>(
      `SELECT ${select.join(', ')} FROM ${quote(scope.table)} WHERE ${ownedBy(scope)} ORDER BY 1`,
      [userId],
    );
    return rows.map((row) => ({ ...row }) as DataRow);
  }

  async ownedIds(scope: RowScope, userId: string): Promise<Set<string>> {
    const [rows] = await this.connection.query<RowDataPacket[]>(
      `SELECT \`id\` FROM ${quote(scope.table)} WHERE ${ownedBy(scope)}`,
      [userId],
    );
    return new Set(rows.map((row) => String(row.id)));
  }

  async existingIds(table: string, ids: string[]): Promise<Set<string>> {
    const found = new Set<string>();
    for (let start = 0; start < ids.length; start += ID_CHUNK) {
      const [rows] = await this.connection.query<RowDataPacket[]>(`SELECT \`id\` FROM ${quote(table)} WHERE \`id\` IN (?)`, [
        ids.slice(start, start + ID_CHUNK),
      ]);
      for (const row of rows) found.add(String(row.id));
    }
    return found;
  }

  async findByKey(scope: RowScope, userId: string, key: DataRow): Promise<DataRow | null> {
    const conditions = [ownedBy(scope), ...Object.keys(key).map((column) => `${quote(column)} = ?`)];
    const [rows] = await this.connection.query<RowDataPacket[]>(
      `SELECT * FROM ${quote(scope.table)} WHERE ${conditions.join(' AND ')} LIMIT 1`,
      [userId, ...Object.values(key)],
    );
    return (rows[0] as DataRow | undefined) ?? null;
  }

  async insert(table: string, rows: DataRow[]): Promise<void> {
    // Rows may leave out different defaulted columns: one statement per shape.
    const shapes = new Map<string, DataRow[]>();
    for (const row of rows) {
      const shape = Object.keys(row).sort().join(',');
      const group = shapes.get(shape);
      if (group) group.push(row);
      else shapes.set(shape, [row]);
    }
    for (const [shape, group] of shapes) {
      const columns = shape.split(',');
      const statement = `INSERT INTO ${quote(table)} (${columns.map(quote).join(', ')}) VALUES ?`;
      let batch: unknown[][] = [];
      let size = 0;
      for (const row of group) {
        const values = columns.map((column) => row[column]);
        batch.push(values);
        size += JSON.stringify(values).length;
        if (batch.length >= INSERT_ROWS || size >= INSERT_CHARS) {
          await this.connection.query(statement, [batch]);
          batch = [];
          size = 0;
        }
      }
      if (batch.length > 0) await this.connection.query(statement, [batch]);
    }
  }
}

export class MysqlDataTransferRepository implements DataTransferRepository {
  constructor(private readonly pool: Pool) {}

  async transaction<T>(work: (session: DataTransferSession) => Promise<T>): Promise<T> {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      const result = await work(new MysqlDataTransferSession(connection));
      await connection.commit();
      return result;
    } catch (error) {
      await connection.rollback();
      if (REJECTED_DATA.has((error as { code?: string }).code ?? '')) {
        throw new DomainError('El archivo tiene datos que chocan con lo guardado o no son válidos. No se importó nada.');
      }
      throw error;
    } finally {
      connection.release();
    }
  }
}
