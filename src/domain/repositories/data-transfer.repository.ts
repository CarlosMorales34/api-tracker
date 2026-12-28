// A stored value as it travels in an export file: money, dates and JSON as text.
export type DataValue = string | number | null;
export type DataRow = Record<string, DataValue>;

// How a table's rows belong to a user: by their own `user_id`, or through the
// parent row `parent.column` points to.
export interface RowScope {
  table: string;
  parent?: RowScope & { column: string };
}

// Table and column names always come from the server's own whitelist.
export interface DataTransferSession {
  // The tables and columns this database has: some migrations may not have run.
  columns(): Promise<Map<string, Set<string>>>;
  // `textColumns` are read as text, exactly as stored.
  selectOwned(scope: RowScope, userId: string, columns: string[], textColumns: string[]): Promise<DataRow[]>;
  ownedIds(scope: RowScope, userId: string): Promise<Set<string>>;
  // Which of these ids are taken, by anyone. Ids only: no content is read.
  existingIds(table: string, ids: string[]): Promise<Set<string>>;
  // The user's own row holding these values.
  findByKey(scope: RowScope, userId: string, key: DataRow): Promise<DataRow | null>;
  insert(table: string, rows: DataRow[]): Promise<void>;
}

export interface DataTransferRepository {
  // One consistent view of the data; nothing is kept if `work` throws.
  transaction<T>(work: (session: DataTransferSession) => Promise<T>): Promise<T>;
}
