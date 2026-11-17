import { Directory, File, Paths } from 'expo-file-system';
import type { SQLiteDatabase } from 'expo-sqlite';

/**
 * Areas saved for offline use, with everything under them and their photos. A download
 * is keyed by its root area. `download_areas` lists every area it covers (`walked` once
 * fetched) and `download_media` lists its photos. Photo files live in `downloaded_media`,
 * shared between downloads that overlap, and are deleted once no download references them.
 */

export type DownloadState = 'walking' | 'photos' | 'done' | 'failed';

export type Download = {
  areaId: string;
  /** Null when the root area isn't in the cache yet (just started, never fetched). */
  name: string | null;
  pathTokens: string[];
  state: DownloadState;
  error: string | null;
  climbs: number;
  photosTotal: number;
  photosDone: number;
  bytes: number;
  createdAt: number;
};

type DownloadRow = {
  area_id: string;
  name: string | null;
  path_tokens: string | null;
  state: DownloadState;
  error: string | null;
  climbs: number;
  photos_total: number;
  photos_done: number;
  bytes: number;
  created_at: number;
};

const MEDIA_DIR = 'openbeta-media';

const DOWNLOAD_SELECT = `
  SELECT d.area_id, d.state, d.error, d.climbs, d.created_at, a.name, a.path_tokens,
    (SELECT COUNT(*) FROM download_media dm WHERE dm.download_id = d.area_id) AS photos_total,
    (SELECT COUNT(*) FROM download_media dm JOIN downloaded_media m ON m.id = dm.media_id
      WHERE dm.download_id = d.area_id AND m.path IS NOT NULL) AS photos_done,
    (SELECT COALESCE(SUM(m.bytes), 0) FROM download_media dm JOIN downloaded_media m ON m.id = dm.media_id
      WHERE dm.download_id = d.area_id AND m.path IS NOT NULL) AS bytes
  FROM downloads d LEFT JOIN areas a ON a.id = d.area_id`;

function toDownload(r: DownloadRow): Download {
  return {
    areaId: r.area_id,
    name: r.name,
    pathTokens: r.path_tokens ? (JSON.parse(r.path_tokens) as string[]) : [],
    state: r.state,
    error: r.error,
    climbs: r.climbs,
    photosTotal: r.photos_total,
    photosDone: r.photos_done,
    bytes: r.bytes,
    createdAt: r.created_at,
  };
}

export async function listDownloads(db: SQLiteDatabase): Promise<Download[]> {
  const rows = await db.getAllAsync<DownloadRow>(`${DOWNLOAD_SELECT} ORDER BY a.name COLLATE NOCASE`);
  return rows.map(toDownload);
}

export async function getDownload(db: SQLiteDatabase, areaId: string): Promise<Download | null> {
  const row = await db.getFirstAsync<DownloadRow>(`${DOWNLOAD_SELECT} WHERE d.area_id = ?`, areaId);
  return row ? toDownload(row) : null;
}

/** The download covering an area: its own if it has one, otherwise one of an ancestor's. */
export async function getDownloadForArea(db: SQLiteDatabase, areaId: string): Promise<Download | null> {
  const row = await db.getFirstAsync<{ download_id: string }>(
    'SELECT download_id FROM download_areas WHERE area_id = ? ORDER BY download_id = ? DESC LIMIT 1',
    areaId,
    areaId,
  );
  return row ? getDownload(db, row.download_id) : null;
}

/** Total size of downloaded photo files. Photos shared by downloads count once. */
export async function downloadedBytes(db: SQLiteDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ n: number | null }>(
    'SELECT SUM(bytes) AS n FROM downloaded_media WHERE path IS NOT NULL',
  );
  return row?.n ?? 0;
}

/**
 * Starts a download, or restarts one to pick up new climbs and photos (also how a failed
 * one is retried). Photos already on disk are kept.
 */
export async function startDownload(db: SQLiteDatabase, areaId: string): Promise<void> {
  const now = Date.now();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO downloads (area_id, state, created_at, updated_at) VALUES (?, 'walking', ?, ?)
       ON CONFLICT(area_id) DO UPDATE SET state = 'walking', error = NULL, updated_at = excluded.updated_at`,
      areaId,
      now,
      now,
    );
    await db.runAsync('INSERT OR IGNORE INTO download_areas (download_id, area_id) VALUES (?, ?)', areaId, areaId);
    await db.runAsync('UPDATE download_areas SET walked = 0 WHERE download_id = ?', areaId);
  });
}

export async function deleteDownloads(db: SQLiteDatabase, areaIds: string[]): Promise<void> {
  if (areaIds.length === 0) return;
  const marks = areaIds.map(() => '?').join(', ');
  await db.withTransactionAsync(async () => {
    await db.runAsync(`DELETE FROM downloads WHERE area_id IN (${marks})`, ...areaIds);
    await db.runAsync(`DELETE FROM download_areas WHERE download_id IN (${marks})`, ...areaIds);
    await db.runAsync(`DELETE FROM download_media WHERE download_id IN (${marks})`, ...areaIds);
  });
  await deleteOrphanMedia(db);
}

async function deleteOrphanMedia(db: SQLiteDatabase): Promise<void> {
  const orphans = await db.getAllAsync<{ id: string; path: string | null }>(
    'SELECT id, path FROM downloaded_media WHERE id NOT IN (SELECT media_id FROM download_media)',
  );
  for (const o of orphans) {
    if (!o.path) continue;
    const file = new File(Paths.document, o.path);
    if (file.exists) file.delete();
  }
  await db.runAsync('DELETE FROM downloaded_media WHERE id NOT IN (SELECT media_id FROM download_media)');
}

/** Local file URIs for whichever of these photos are downloaded. */
export async function localMediaUris(db: SQLiteDatabase, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const rows = await db.getAllAsync<{ id: string; path: string }>(
    `SELECT id, path FROM downloaded_media WHERE path IS NOT NULL AND id IN (${ids.map(() => '?').join(', ')})`,
    ...ids,
  );
  return new Map(rows.map((r) => [r.id, new File(Paths.document, r.path).uri]));
}

// The rest is for the download queue.

export async function listActiveDownloadIds(db: SQLiteDatabase): Promise<string[]> {
  const rows = await db.getAllAsync<{ area_id: string }>(
    "SELECT area_id FROM downloads WHERE state IN ('walking', 'photos') ORDER BY created_at",
  );
  return rows.map((r) => r.area_id);
}

export async function setDownloadState(
  db: SQLiteDatabase,
  areaId: string,
  state: DownloadState,
  error: string | null = null,
): Promise<void> {
  await db.runAsync(
    'UPDATE downloads SET state = ?, error = ?, updated_at = ? WHERE area_id = ?',
    state,
    error,
    Date.now(),
    areaId,
  );
}

export async function listUnwalkedAreas(db: SQLiteDatabase, downloadId: string, limit: number): Promise<string[]> {
  const rows = await db.getAllAsync<{ area_id: string }>(
    'SELECT area_id FROM download_areas WHERE download_id = ? AND walked = 0 LIMIT ?',
    downloadId,
    limit,
  );
  return rows.map((r) => r.area_id);
}

/** Marks an area fetched and queues its sub-areas. */
export async function markAreaWalked(
  db: SQLiteDatabase,
  downloadId: string,
  areaId: string,
  childIds: string[],
): Promise<void> {
  await db.withTransactionAsync(async () => {
    for (const id of childIds) {
      await db.runAsync('INSERT OR IGNORE INTO download_areas (download_id, area_id) VALUES (?, ?)', downloadId, id);
    }
    await db.runAsync(
      'UPDATE download_areas SET walked = 1 WHERE download_id = ? AND area_id = ?',
      downloadId,
      areaId,
    );
  });
}

/** Counts the climbs cached so far under a download and stores the total. */
export async function updateDownloadClimbCount(db: SQLiteDatabase, downloadId: string): Promise<number> {
  const row = await db.getFirstAsync<{ n: number }>(
    `SELECT COUNT(*) AS n FROM area_climbs
     WHERE area_id IN (SELECT area_id FROM download_areas WHERE download_id = ?)`,
    downloadId,
  );
  const n = row?.n ?? 0;
  await db.runAsync('UPDATE downloads SET climbs = ? WHERE area_id = ?', n, downloadId);
  return n;
}

/**
 * Records every photo of the download's areas and climbs, as cached by the walk.
 * `urlFor` picks the remote URL to save from.
 */
export async function collectDownloadMedia(
  db: SQLiteDatabase,
  downloadId: string,
  urlFor: (mediaUrl: string) => string,
): Promise<void> {
  const rows = await db.getAllAsync<{ id: string; media_url: string }>(
    `SELECT json_extract(j.value, '$.id') AS id, json_extract(j.value, '$.mediaUrl') AS media_url
       FROM areas a, json_each(a.media) j
       WHERE a.id IN (SELECT area_id FROM download_areas WHERE download_id = ?1)
     UNION
     SELECT json_extract(j.value, '$.id'), json_extract(j.value, '$.mediaUrl')
       FROM remote_climbs c, json_each(c.data, '$.media') j
       WHERE c.area_id IN (SELECT area_id FROM download_areas WHERE download_id = ?1)`,
    downloadId,
  );
  await db.withTransactionAsync(async () => {
    for (const r of rows) {
      if (!r.id || !r.media_url) continue;
      await db.runAsync('INSERT OR IGNORE INTO downloaded_media (id, url) VALUES (?, ?)', r.id, urlFor(r.media_url));
      await db.runAsync(
        'INSERT OR IGNORE INTO download_media (download_id, media_id) VALUES (?, ?)',
        downloadId,
        r.id,
      );
    }
  });
}

export async function listPendingMedia(
  db: SQLiteDatabase,
  downloadId: string,
  limit: number,
): Promise<{ id: string; url: string }[]> {
  return db.getAllAsync<{ id: string; url: string }>(
    `SELECT m.id, m.url FROM download_media dm JOIN downloaded_media m ON m.id = dm.media_id
     WHERE dm.download_id = ? AND m.path IS NULL LIMIT ?`,
    downloadId,
    limit,
  );
}

export function mediaFile(id: string): { file: File; path: string } {
  const dir = new Directory(Paths.document, MEDIA_DIR);
  if (!dir.exists) dir.create({ intermediates: true });
  const path = `${MEDIA_DIR}/${id}.jpg`;
  return { file: new File(Paths.document, path), path };
}

/** Returns false if the photo's row is gone (its downloads were deleted meanwhile). */
export async function setMediaFile(db: SQLiteDatabase, id: string, path: string, bytes: number): Promise<boolean> {
  const res = await db.runAsync('UPDATE downloaded_media SET path = ?, bytes = ? WHERE id = ?', path, bytes, id);
  return res.changes > 0;
}

/** Drops a photo the media host can't serve, so the download can still finish. */
export async function dropDownloadMedia(db: SQLiteDatabase, downloadId: string, mediaId: string): Promise<void> {
  await db.runAsync('DELETE FROM download_media WHERE download_id = ? AND media_id = ?', downloadId, mediaId);
  await deleteOrphanMedia(db);
}
