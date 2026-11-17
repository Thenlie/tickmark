import type { SQLiteDatabase } from 'expo-sqlite';

export type TableInfo = { name: string; type: 'table' | 'view'; rowCount: number };

export type Column = {
  cid: number;
  name: string;
  type: string;
  notnull: number;
  dflt_value: string | null;
  pk: number;
};

export type Index = { name: string; unique: number; origin: string; columns: string[] };

export type ForeignKey = { from: string; table: string; to: string; on_delete: string };

export type Schema = { columns: Column[]; indexes: Index[]; foreignKeys: ForeignKey[]; sql: string | null };

/** A row as returned by `getRows`. Tables carry their `rowid` as `__rowid`; views have none. */
export type Row = Record<string, unknown> & { __rowid?: number };

export type RowFilter = { column: string; value: string };

export const ROWID = '__rowid';

/** Quotes an SQL identifier. Identifiers can't be bound as params, so only pass validated names. */
export function quoteIdent(name: string): string {
  return `"${name.replaceAll('"', '""')}"`;
}

/** Builds the paged row query. `table` and `filter.column` must already be validated. */
export function buildRowsQuery(
  table: TableInfo,
  { limit, filter }: { limit: number; filter?: RowFilter },
): { sql: string; params: (string | number)[] } {
  const select = table.type === 'table' ? `rowid AS ${ROWID}, *` : '*';
  const params: (string | number)[] = [];
  let sql = `SELECT ${select} FROM ${quoteIdent(table.name)}`;
  if (filter && filter.value !== '') {
    sql += ` WHERE CAST(${quoteIdent(filter.column)} AS TEXT) LIKE ?`;
    params.push(`%${filter.value}%`);
  }
  if (table.type === 'table') sql += ' ORDER BY rowid';
  sql += ' LIMIT ?';
  params.push(limit);
  return { sql, params };
}

/** Display text for a cell. JSON strings are pretty-printed when `pretty` is set. */
export function formatValue(value: unknown, pretty = false): string {
  if (value === null || value === undefined) return 'NULL';
  if (value instanceof Uint8Array) return `<blob ${value.byteLength} bytes>`;
  if (typeof value !== 'string') return String(value);
  if (pretty && /^\s*[[{]/.test(value)) {
    try {
      return JSON.stringify(JSON.parse(value), null, 2);
    } catch {
      // Not JSON after all; show as-is.
    }
  }
  return value;
}

export async function listTableNames(db: SQLiteDatabase): Promise<string[]> {
  const rows = await db.getAllAsync<{ name: string }>(
    `SELECT name FROM sqlite_master WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%' ORDER BY name`,
  );
  return rows.map((r) => r.name);
}

export async function listTables(db: SQLiteDatabase): Promise<TableInfo[]> {
  const rows = await db.getAllAsync<{ name: string; type: 'table' | 'view' }>(
    `SELECT name, type FROM sqlite_master WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%' ORDER BY name`,
  );
  return Promise.all(
    rows.map(async (r) => {
      const count = await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${quoteIdent(r.name)}`);
      return { ...r, rowCount: count?.n ?? 0 };
    }),
  );
}

export async function getUserVersion(db: SQLiteDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  return row?.user_version ?? 0;
}

/** Looks `name` up in `sqlite_master` so it is safe to quote into SQL. Throws if unknown. */
export async function resolveTable(db: SQLiteDatabase, name: string): Promise<TableInfo> {
  const tables = await listTables(db);
  const table = tables.find((t) => t.name === name);
  if (!table) throw new Error(`Unknown table: ${name}`);
  return table;
}

export async function getSchema(db: SQLiteDatabase, name: string): Promise<Schema> {
  const table = await resolveTable(db, name);
  const q = quoteIdent(table.name);
  const columns = await db.getAllAsync<Column>(`PRAGMA table_info(${q})`);
  const indexList = await db.getAllAsync<{ name: string; unique: number; origin: string }>(
    `PRAGMA index_list(${q})`,
  );
  const indexes = await Promise.all(
    indexList.map(async (i) => {
      const cols = await db.getAllAsync<{ name: string }>(`PRAGMA index_info(${quoteIdent(i.name)})`);
      return { ...i, columns: cols.map((c) => c.name) };
    }),
  );
  const foreignKeys = await db.getAllAsync<ForeignKey>(`PRAGMA foreign_key_list(${q})`);
  const master = await db.getFirstAsync<{ sql: string | null }>(
    'SELECT sql FROM sqlite_master WHERE name = ?',
    table.name,
  );
  return { columns, indexes, foreignKeys, sql: master?.sql ?? null };
}

export async function getRows(
  db: SQLiteDatabase,
  name: string,
  { limit, filter }: { limit: number; filter?: RowFilter },
): Promise<{ table: TableInfo; columns: string[]; rows: Row[] }> {
  const table = await resolveTable(db, name);
  const columns = (await db.getAllAsync<Column>(`PRAGMA table_info(${quoteIdent(table.name)})`)).map((c) => c.name);
  const safeFilter = filter && columns.includes(filter.column) ? filter : undefined;
  const { sql, params } = buildRowsQuery(table, { limit, filter: safeFilter });
  const rows = await db.getAllAsync<Row>(sql, params);
  return { table, columns, rows };
}

export async function getRow(db: SQLiteDatabase, name: string, rowid: number): Promise<Row | null> {
  const table = await resolveTable(db, name);
  return db.getFirstAsync<Row>(`SELECT * FROM ${quoteIdent(table.name)} WHERE rowid = ?`, rowid);
}

export async function deleteRow(db: SQLiteDatabase, name: string, rowid: number): Promise<void> {
  const table = await resolveTable(db, name);
  if (table.type !== 'table') throw new Error(`Cannot delete from view: ${name}`);
  await db.runAsync(`DELETE FROM ${quoteIdent(table.name)} WHERE rowid = ?`, rowid);
}
