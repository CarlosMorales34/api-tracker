import { createHash } from 'node:crypto';
import { DomainError } from '../../../domain/errors/domain.error';
import { DataRow, DataTransferRepository, DataTransferSession } from '../../../domain/repositories/data-transfer.repository';
import { ImportFile } from './data-transfer-file';
import { DATA_TABLES, scopeOf, TableSpec, tableSpec } from './data-transfer-tables';

export interface ImportReport {
  added: number;
  skipped: number;
  tables: Record<string, { added: number; skipped: number }>;
}

const lower = (value: unknown) => String(value).toLowerCase();

// The id a row gets when its own is taken by another account. Always the same
// for the same user and row, so importing the file again finds it.
function ownId(userId: string, table: string, fileId: string): string {
  const hex = createHash('sha256').update(`${userId}:${table}:${fileId}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function assertStorable(file: ImportFile, available: Map<string, Set<string>>): void {
  for (const [table, rows] of file.tables) {
    if (rows.length === 0) continue;
    const columns = available.get(table);
    const lost = !columns || rows.some((row) => Object.entries(row).some(([column, value]) => value !== null && !columns.has(column)));
    if (lost) {
      throw new DomainError(
        `El servidor todavía no puede guardar todo lo de "${table}": falta aplicar una migración. No se importó nada.`,
      );
    }
  }
}

// Adds the records of the file that the user does not have. Never updates nor
// deletes, everything belongs to the authenticated user, all or nothing.
export class ImportUserDataUseCase {
  constructor(private readonly repository: DataTransferRepository) {}

  async execute(userId: string, file: ImportFile): Promise<ImportReport> {
    return this.repository.transaction(async (session) => {
      const available = await session.columns();
      assertStorable(file, available);
      const run = new ImportRun(session, userId, available);
      const report: ImportReport = { added: 0, skipped: 0, tables: {} };
      for (const spec of DATA_TABLES) {
        const rows = file.tables.get(spec.name) ?? [];
        if (rows.length === 0) continue;
        const added = await run.importTable(spec, rows);
        report.tables[spec.name] = { added, skipped: rows.length - added };
        report.added += added;
        report.skipped += rows.length - added;
      }
      return report;
    });
  }
}

class ImportRun {
  private readonly owned = new Map<string, Set<string>>();
  // table -> id in the file -> id of that record in this account
  private readonly ids = new Map<string, Map<string, string>>();
  // table -> ids in the file written by this import
  private readonly written = new Map<string, Set<string>>();

  constructor(
    private readonly session: DataTransferSession,
    private readonly userId: string,
    private readonly available: Map<string, Set<string>>,
  ) {}

  private async ownedIds(table: string): Promise<Set<string>> {
    let ids = this.owned.get(table);
    if (!ids) {
      const found = this.available.has(table)
        ? await this.session.ownedIds(scopeOf(tableSpec(table)!), this.userId)
        : new Set<string>();
      ids = new Set([...found].map(lower));
      this.owned.set(table, ids);
    }
    return ids;
  }

  // Points every reference at one of the user's own records.
  private async resolveRefs(spec: TableSpec, row: DataRow): Promise<DataRow> {
    const values: DataRow = { ...row };
    for (const [column, { ref, soft }] of Object.entries(spec.columns)) {
      const value = values[column];
      if (!ref || column === 'id' || value === null || value === undefined) continue;
      const known = this.ids.get(ref)?.get(lower(value));
      if (known !== undefined) {
        values[column] = known;
      } else if ((await this.ownedIds(ref)).has(lower(value))) {
        continue;
      } else if (soft) {
        // It may name a record deleted long ago, never someone else's.
        if ((await this.session.existingIds(ref, [String(value)])).size > 0) values[column] = null;
      } else {
        throw new DomainError(
          `El archivo apunta en "${spec.name}.${column}" a un registro que no está en el archivo ni es tuyo. No se importó nada.`,
        );
      }
    }
    return values;
  }

  private async findExisting(spec: TableSpec, values: DataRow): Promise<DataRow | null> {
    for (const key of spec.keys ?? []) {
      if (key.some((column) => values[column] === null || values[column] === undefined)) continue;
      const criteria: DataRow = Object.fromEntries(key.map((column) => [column, values[column]!]));
      const found = await this.session.findByKey(scopeOf(spec), this.userId, criteria);
      if (found) return found;
    }
    return null;
  }

  async importTable(spec: TableSpec, rows: DataRow[]): Promise<number> {
    const columns = this.available.get(spec.name)!;
    const hasId = 'id' in spec.columns;
    const mine = hasId ? await this.ownedIds(spec.name) : null;
    const fileIds = hasId ? rows.map((row) => String(row.id)) : [];
    const taken = new Set(
      [...(await this.session.existingIds(spec.name, fileIds.filter((id) => !mine!.has(lower(id)))))].map(lower),
    );
    // With nothing of this kind there is nothing to collide with.
    const mayExist = !mine || mine.size > 0;
    const idMap = new Map<string, string>();
    const written = new Set<string>();
    this.ids.set(spec.name, idMap);
    this.written.set(spec.name, written);

    let hasActive =
      spec.singleActive !== undefined &&
      (await this.session.findByKey(scopeOf(spec), this.userId, { [spec.singleActive]: 1 })) !== null;
    const inserts: DataRow[] = [];

    for (const row of rows) {
      const fileId = hasId ? lower(row.id) : '';
      const replacement = hasId ? ownId(this.userId, spec.name, fileId) : '';
      if (mine?.has(fileId)) {
        idMap.set(fileId, String(row.id));
        continue;
      }
      if (mine?.has(replacement)) {
        idMap.set(fileId, replacement);
        continue;
      }

      const values = await this.resolveRefs(spec, row);
      if (spec.partOf) {
        const parent = spec.columns[spec.partOf]!.ref!;
        if (!this.written.get(parent)?.has(lower(row[spec.partOf]))) continue;
      }
      if (mayExist) {
        const existing = await this.findExisting(spec, values);
        if (existing) {
          if (hasId) idMap.set(fileId, String(existing.id));
          continue;
        }
      }

      const insert: DataRow = Object.fromEntries(Object.entries(values).filter(([column]) => columns.has(column)));
      if (hasId) {
        insert.id = taken.has(fileId) ? replacement : String(row.id);
        idMap.set(fileId, insert.id);
        written.add(fileId);
      }
      if (spec.singleActive && insert[spec.singleActive] !== 0) {
        if (hasActive) insert[spec.singleActive] = 0;
        hasActive = true;
      }
      if (!spec.through) insert.user_id = this.userId;
      inserts.push(insert);
    }

    if (inserts.length > 0) await this.session.insert(spec.name, inserts);
    return inserts.length;
  }
}
