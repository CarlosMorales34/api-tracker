import { DataRow, DataTransferRepository } from '../../../domain/repositories/data-transfer.repository';
import { EXPORT_APP, EXPORT_VERSION, UserDataExport } from './data-transfer-file';
import { DATA_TABLES, isTextColumn, scopeOf } from './data-transfer-tables';

export class ExportUserDataUseCase {
  constructor(private readonly repository: DataTransferRepository) {}

  async execute(userId: string): Promise<UserDataExport> {
    const tables = await this.repository.transaction(async (session) => {
      const available = await session.columns();
      const result: Record<string, DataRow[]> = {};
      const exportedIds = new Map<string, Set<unknown>>();
      for (const spec of DATA_TABLES) {
        const existing = available.get(spec.name);
        if (!existing) continue;
        const columns = Object.keys(spec.columns).filter((column) => existing.has(column));
        const textColumns = columns.filter((column) => isTextColumn(spec.columns[column]!));
        let rows = await session.selectOwned(scopeOf(spec), userId, columns, textColumns);
        // A link to something that is not in this export must not leave with it.
        for (const column of columns) {
          const { ref, soft, nullable } = spec.columns[column]!;
          if (!ref || soft) continue;
          const known = exportedIds.get(ref);
          const unknown = (row: DataRow) => row[column] !== null && !known?.has(row[column]);
          rows = nullable
            ? rows.map((row) => (unknown(row) ? { ...row, [column]: null } : row))
            : rows.filter((row) => !unknown(row));
        }
        exportedIds.set(spec.name, new Set(rows.map((row) => row.id)));
        result[spec.name] = rows;
      }
      return result;
    });
    return { app: EXPORT_APP, version: EXPORT_VERSION, exportedAt: new Date().toISOString(), tables };
  }
}
