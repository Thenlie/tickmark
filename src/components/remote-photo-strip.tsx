import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import type { OpenBetaPhoto } from '@/climb/types';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { localMediaUris } from '@/db/downloads';
import { useDbQuery } from '@/hooks/use-db-query';
import { logError } from '@/log';
import { mediaRemoteUrl, THUMB_WIDTH } from '@/openbeta/media';

export type PhotoGroup = { title: string; photos: OpenBetaPhoto[] };

const HEIGHT = 160;
const MAX_WIDTH = 280;

/**
 * OpenBeta photos, each from the first place it's available: a downloaded area's file,
 * the media host when online, or expo-image's disk cache when offline. Photos with no
 * source, or whose image fails to load, are left out, and groups with none render nothing.
 */
export function RemotePhotoStrip({ groups, online }: { groups: PhotoGroup[]; online: boolean }) {
  const ids = groups.flatMap((g) => g.photos.map((p) => p.id));
  const key = ids.join(',');
  const { data: local } = useDbQuery((db) => localMediaUris(db, ids), ['downloaded_media'], key);
  // URIs that failed to load (e.g. a 404 from the media host), hidden from then on.
  const [broken, setBroken] = useState<Set<string>>(new Set());

  // Offline: which remote thumbnails are still in the browsing cache.
  const [cached, setCached] = useState<{ key: string; uris: Map<string, string> } | null>(null);
  useEffect(() => {
    if (online || !local) return;
    let cancelled = false;
    const missing = groups.flatMap((g) => g.photos).filter((p) => !local.has(p.id));
    void Promise.all(
      missing.map(async (p) => {
        const path = await Image.getCachePathAsync(mediaRemoteUrl(p, THUMB_WIDTH)).catch((e) => {
          logError('photo', e, { photo: p.id });
          return null;
        });
        return path ? ([p.id, path.startsWith('file:') ? path : `file://${path}`] as const) : null;
      }),
    ).then((found) => {
      if (!cancelled) setCached({ key, uris: new Map(found.filter((f) => f !== null)) });
    });
    return () => {
      cancelled = true;
    };
    // `groups` is keyed by `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online, local, key]);

  if (!local) return null;
  const offlineCache = cached?.key === key ? cached.uris : null;
  const resolved = groups
    .map((g) => ({
      title: g.title,
      photos: g.photos
        .map((p) => ({
          photo: p,
          uri: local.get(p.id) ?? (online ? mediaRemoteUrl(p, THUMB_WIDTH) : offlineCache?.get(p.id)),
        }))
        .filter((p): p is { photo: OpenBetaPhoto; uri: string } => !!p.uri && !broken.has(p.uri)),
    }))
    .filter((g) => g.photos.length > 0);
  if (resolved.length === 0) return null;

  return (
    <ThemedView style={styles.wrap}>
      {resolved.map((g) => (
        <ThemedView key={g.title} style={styles.group}>
          <ThemedText type="smallBold" themeColor="textSecondary" style={styles.title}>
            {g.title.toUpperCase()}
          </ThemedText>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
            {g.photos.map(({ photo, uri }) => (
              <ThemedView key={photo.id} style={styles.tile}>
                <Image
                  source={{ uri }}
                  cachePolicy={uri.startsWith('file:') ? 'memory' : 'disk'}
                  contentFit="cover"
                  transition={150}
                  accessibilityIgnoresInvertColors
                  onError={(e) => {
                    logError('photo', e.error, { photo: photo.id, uri });
                    setBroken((prev) => new Set(prev).add(uri));
                  }}
                  style={[styles.image, { width: tileWidth(photo) }]}
                />
                {photo.username && (
                  <ThemedText type="small" themeColor="textSecondary" numberOfLines={1} style={{ width: tileWidth(photo) }}>
                    Photo: {photo.username}
                  </ThemedText>
                )}
              </ThemedView>
            ))}
          </ScrollView>
        </ThemedView>
      ))}
    </ThemedView>
  );
}

function tileWidth(p: OpenBetaPhoto): number {
  if (!p.width || !p.height) return HEIGHT;
  return Math.min(MAX_WIDTH, Math.round((HEIGHT * p.width) / p.height));
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.three },
  group: { gap: Spacing.two },
  title: { letterSpacing: 0.6 },
  row: { gap: Spacing.two },
  tile: { gap: Spacing.one },
  image: { height: HEIGHT, borderRadius: Spacing.two },
});
