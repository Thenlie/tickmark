import type { OpenBetaPhoto } from '@/climb/types';

// Read-only public images, so dev builds can use the production host even when the API
// points at a local server.
const MEDIA_BASE = process.env.EXPO_PUBLIC_OPENBETA_MEDIA_URL ?? 'https://media.openbeta.io';

/** Width for thumbnails in a photo strip. */
export const THUMB_WIDTH = 600;
/** Width saved for downloaded areas: sharp full screen on a phone, a fraction of the original's size. */
export const DOWNLOAD_WIDTH = 1200;

/** The media host resizes on the fly when given `w`. Originals can be several MB. */
export function mediaRemoteUrl(photo: Pick<OpenBetaPhoto, 'mediaUrl'>, width: number): string {
  const path = photo.mediaUrl.startsWith('/') ? photo.mediaUrl : `/${photo.mediaUrl}`;
  return `${MEDIA_BASE.replace(/\/$/, '')}${path}?w=${width}`;
}
