import type { Download } from '@/db/downloads';

export function formatBytes(bytes: number): string {
  if (bytes < 1_000_000) return `${Math.max(0, Math.round(bytes / 1000))} KB`;
  if (bytes < 1_000_000_000) return `${(bytes / 1_000_000).toFixed(bytes < 10_000_000 ? 1 : 0)} MB`;
  return `${(bytes / 1_000_000_000).toFixed(1)} GB`;
}

/** One line describing where a download is at. */
export function downloadStatus(d: Download): string {
  switch (d.state) {
    case 'walking':
      return d.climbs > 0 ? `Saving climbs… ${d.climbs} so far` : 'Waiting to start…';
    case 'photos':
      return `Saving photos… ${d.photosDone} of ${d.photosTotal}`;
    case 'done': {
      const photos = d.photosTotal === 1 ? '1 photo' : `${d.photosTotal} photos`;
      const climbs = d.climbs === 1 ? '1 climb' : `${d.climbs} climbs`;
      return `${climbs} · ${photos} · ${formatBytes(d.bytes)}`;
    }
    case 'failed':
      return d.error ?? 'Download failed.';
  }
}
