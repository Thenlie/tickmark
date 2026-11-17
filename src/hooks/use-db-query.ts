import { addDatabaseChangeListener, useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';

/**
 * Runs `load` now and again whenever one of `tables` changes. Requires the provider to
 * open the database with `enableChangeListener: true`. `key` restarts the query when
 * its inputs change (e.g. the climb id). `reload` reruns the query right away and
 * resolves once its result is in `data`.
 */
export function useDbQuery<T>(
  load: (db: SQLiteDatabase) => Promise<T>,
  tables: string[],
  key: string,
): { data: T | undefined; reload: () => Promise<void> } {
  const db = useSQLiteContext();
  const [data, setData] = useState<T>();
  const run = useEffectEvent(() => load(db));
  const tablesKey = tables.join(',');
  const refreshRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    let cancelled = false;
    let queued: ReturnType<typeof setTimeout> | null = null;
    const refresh = () =>
      run().then((value) => {
        if (!cancelled) setData(value);
      });
    refreshRef.current = refresh;
    void refresh();

    const watched = tablesKey.split(',');
    const sub = addDatabaseChangeListener((event) => {
      if (!watched.includes(event.tableName) || queued) return;
      // Coalesce bursts (e.g. a transaction touching many rows) into one reload.
      queued = setTimeout(() => {
        queued = null;
        void refresh();
      }, 50);
    });
    return () => {
      cancelled = true;
      sub.remove();
      if (queued) clearTimeout(queued);
    };
  }, [db, tablesKey, key]);

  const reload = useCallback(() => refreshRef.current(), []);
  return { data, reload };
}
