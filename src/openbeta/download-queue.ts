import { File, Paths } from 'expo-file-system';
import { getNetworkStateAsync } from 'expo-network';
import type { SQLiteDatabase } from 'expo-sqlite';

import { getChildren } from '@/db/areas';
import { logError } from '@/log';
import {
  collectDownloadMedia,
  dropDownloadMedia,
  getDownload,
  listActiveDownloadIds,
  listPendingMedia,
  listUnwalkedAreas,
  markAreaWalked,
  mediaFile,
  setDownloadState,
  setMediaFile,
  updateDownloadClimbCount,
} from '@/db/downloads';

import { refreshArea } from './area-cache';
import { isRetryable } from './client';
import { DOWNLOAD_WIDTH, mediaRemoteUrl } from './media';

/**
 * Fetches downloaded areas for offline use: first every area under the root (which also
 * caches their climbs), then every photo. Progress lives in the database, so a run cut
 * short by a lost connection or a killed app picks up where it stopped. Every step can
 * run twice without harm.
 */

export const MAX_DOWNLOAD_CLIMBS = 5000;
export const TOO_BIG_MESSAGE = 'Too big to download. Pick a smaller area.';

const CONCURRENCY = 3;
/** Rough size of one photo at `DOWNLOAD_WIDTH`, for the free-space check. */
const PHOTO_ESTIMATE_BYTES = 300_000;
const FREE_SPACE_MARGIN_BYTES = 200_000_000;

export function tooBigToDownload(totalClimbs: number | null): boolean {
  return totalClimbs != null && totalClimbs > MAX_DOWNLOAD_CLIMBS;
}

let running: Promise<void> | null = null;
let rerun = false;

/** Works through every unfinished download. Safe to call any time; concurrent calls share one run. */
export function runDownloads(db: SQLiteDatabase): Promise<void> {
  if (running) {
    rerun = true;
    return running;
  }
  running = (async () => {
    try {
      do {
        rerun = false;
        for (const id of await listActiveDownloadIds(db)) {
          // Stop at the first transient error: the connection is probably gone.
          if (!(await runOne(db, id))) return;
        }
      } while (rerun);
    } finally {
      running = null;
    }
  })();
  return running;
}

/** Returns false when the download should be continued later. */
async function runOne(db: SQLiteDatabase, id: string): Promise<boolean> {
  const download = await getDownload(db, id);
  if (!download) return true;

  if (download.state === 'walking') {
    for (;;) {
      const batch = await listUnwalkedAreas(db, id, CONCURRENCY);
      if (batch.length === 0) break;
      try {
        await Promise.all(batch.map((areaId) => walkArea(db, id, areaId)));
      } catch (e) {
        logError('download', e, { download: id, phase: 'walk', areas: batch });
        if (isRetryable(e)) return false;
        await setDownloadState(db, id, 'failed', e instanceof Error ? e.message : 'OpenBeta returned an error.');
        return true;
      }
      // Deleted while running.
      if (!(await getDownload(db, id))) return true;
      if ((await updateDownloadClimbCount(db, id)) > MAX_DOWNLOAD_CLIMBS) {
        logError('download', TOO_BIG_MESSAGE, { download: id });
        await setDownloadState(db, id, 'failed', TOO_BIG_MESSAGE);
        return true;
      }
    }
    await collectDownloadMedia(db, id, (mediaUrl) => mediaRemoteUrl({ mediaUrl }, DOWNLOAD_WIDTH));
    await setDownloadState(db, id, 'photos');
  }

  for (;;) {
    const batch = await listPendingMedia(db, id, CONCURRENCY);
    if (batch.length === 0) break;
    if (Paths.availableDiskSpace < batch.length * PHOTO_ESTIMATE_BYTES + FREE_SPACE_MARGIN_BYTES) {
      logError('download', 'Not enough free space', { download: id, available: Paths.availableDiskSpace });
      await setDownloadState(db, id, 'failed', 'Not enough free space on this phone.');
      return true;
    }
    const results = await Promise.all(batch.map((m) => downloadPhoto(db, id, m)));
    if (results.includes(false)) return false;
    if (!(await getDownload(db, id))) return true;
  }

  // "Update" may have restarted the walk while photos were downloading.
  if ((await getDownload(db, id))?.state === 'photos') await setDownloadState(db, id, 'done');
  return true;
}

async function walkArea(db: SQLiteDatabase, downloadId: string, areaId: string): Promise<void> {
  await refreshArea(db, areaId);
  const children = await getChildren(db, areaId);
  await markAreaWalked(
    db,
    downloadId,
    areaId,
    children.filter((c) => c.totalClimbs !== 0).map((c) => c.id),
  );
}

/** Returns false when offline, so the photo is tried again later. */
async function downloadPhoto(db: SQLiteDatabase, downloadId: string, media: { id: string; url: string }) {
  const { file, path } = mediaFile(media.id);
  try {
    const saved = await File.downloadFileAsync(media.url, file, { idempotent: true });
    if (!(await setMediaFile(db, media.id, path, saved.size))) {
      if (file.exists) file.delete();
    }
    return true;
  } catch (e) {
    if (file.exists) file.delete();
    const network = await getNetworkStateAsync();
    const offline = network.isInternetReachable === false || network.isConnected === false;
    logError('download', e, { download: downloadId, photo: media.id, url: media.url, offline });
    if (offline) return false;
    // Online but the host can't serve it (e.g. removed from OpenBeta). "Update" tries again.
    await dropDownloadMedia(db, downloadId, media.id);
    return true;
  }
}
