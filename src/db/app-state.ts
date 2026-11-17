import type { SQLiteDatabase } from 'expo-sqlite';

/** Small app-wide values that don't belong to any one record. */
export async function getAppState(db: SQLiteDatabase, key: string): Promise<string | null> {
  const row = await db.getFirstAsync<{ value: string | null }>('SELECT value FROM app_state WHERE key = ?', key);
  return row?.value ?? null;
}

export async function setAppState(db: SQLiteDatabase, key: string, value: string): Promise<void> {
  await db.runAsync(
    'INSERT INTO app_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    key,
    value,
  );
}
