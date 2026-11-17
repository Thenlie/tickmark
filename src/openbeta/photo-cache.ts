import { Image } from 'expo-image';
import type { SQLiteDatabase } from 'expo-sqlite';

import { getAppState, setAppState } from '@/db/app-state';

const KEY = 'photo_cache_cleared_at';
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * Photos seen while browsing live in expo-image's disk cache, which we clear once a day.
 * Downloaded areas keep their photos as our own files, so this never touches them.
 * Runs at launch and on foreground; a killed app gets no "close" event to hook.
 */
export async function expireTransientPhotos(db: SQLiteDatabase): Promise<void> {
  const last = Number((await getAppState(db, KEY)) ?? 0);
  const now = Date.now();
  if (now - last < MAX_AGE_MS) return;
  await Image.clearDiskCache();
  await setAppState(db, KEY, String(now));
}
