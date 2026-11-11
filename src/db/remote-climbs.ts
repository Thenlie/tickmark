import type { SQLiteDatabase } from 'expo-sqlite';

import type { RemoteClimb } from '@/openbeta/queries';

export type CachedClimb = { climb: RemoteClimb; areaId: string | null; fetchedAt: number };

/** Stores OpenBeta climbs as fetched, so Explore can show their details offline. */
export async function upsertRemoteClimbs(db: SQLiteDatabase, areaId: string | null, climbs: RemoteClimb[]) {
  const now = Date.now();
  await db.withTransactionAsync(async () => {
    for (const c of climbs) {
      await db.runAsync(
        `INSERT INTO remote_climbs (id, area_id, data, fetched_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           area_id = COALESCE(excluded.area_id, remote_climbs.area_id),
           data = excluded.data,
           fetched_at = excluded.fetched_at`,
        c.uuid,
        areaId,
        JSON.stringify(c),
        now,
      );
    }
  });
}

export async function getRemoteClimb(db: SQLiteDatabase, id: string): Promise<CachedClimb | null> {
  const row = await db.getFirstAsync<{ area_id: string | null; data: string; fetched_at: number }>(
    'SELECT area_id, data, fetched_at FROM remote_climbs WHERE id = ?',
    id,
  );
  return row ? { climb: JSON.parse(row.data) as RemoteClimb, areaId: row.area_id, fetchedAt: row.fetched_at } : null;
}
