import { DataRow } from '../../../domain/repositories/data-transfer.repository';

export const EXPORT_APP = 'vitalis';
export const EXPORT_VERSION = 1;

export interface UserDataExport {
  app: typeof EXPORT_APP;
  version: typeof EXPORT_VERSION;
  exportedAt: string;
  tables: Record<string, DataRow[]>;
}

// A file that has passed validation: known tables and columns, checked values.
export interface ImportFile {
  tables: Map<string, DataRow[]>;
}
