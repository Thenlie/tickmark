import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useSQLiteContext } from 'expo-sqlite';
import { Alert, Pressable } from 'react-native';

import type { Area } from '@/climb/types';
import { Spacing } from '@/constants/theme';
import { deleteDownloads, startDownload, type Download } from '@/db/downloads';
import { useTheme } from '@/hooks/use-theme';
import { downloadStatus } from '@/openbeta/download-labels';
import { logError } from '@/log';
import { runDownloads, TOO_BIG_MESSAGE, tooBigToDownload } from '@/openbeta/download-queue';

/**
 * Header button that saves an area, everything under it and its photos for offline use.
 * `download` is the one covering this area: its own, or an ancestor's.
 */
export function DownloadButton({
  area,
  download,
  online,
  cellular,
}: {
  area: Area;
  download: Download | null;
  online: boolean;
  cellular: boolean;
}) {
  const db = useSQLiteContext();
  const theme = useTheme();
  const own = download?.areaId === area.id ? download : null;

  const start = async () => {
    await startDownload(db, area.id);
    void runDownloads(db).catch((e) => logError('download', e));
  };
  const remove = () =>
    Alert.alert('Delete download?', `${area.name} and its photos will be removed from this phone.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void deleteDownloads(db, [area.id]) },
    ]);

  const onPress = () => {
    if (download && !own) {
      const parent = download.name ?? 'a larger area';
      Alert.alert(
        download.state === 'done' ? 'Already downloaded' : 'Part of another download',
        `Saved on this phone with ${parent}. Manage it from that area or the Downloaded list.`,
      );
      return;
    }
    if (!own) {
      if (tooBigToDownload(area.totalClimbs)) {
        Alert.alert('Too big', TOO_BIG_MESSAGE);
        return;
      }
      const climbs = area.totalClimbs != null ? `${area.totalClimbs} climbs` : 'Every climb';
      const notes = [
        `${climbs} and their photos will be saved on this phone for use without signal.`,
        cellular ? "You're on cellular data. Photos can add up to many MB." : null,
        online ? null : 'It will start when you have signal.',
      ].filter(Boolean);
      Alert.alert(`Download ${area.name}?`, notes.join('\n\n'), [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Download', onPress: () => void start() },
      ]);
      return;
    }
    switch (own.state) {
      case 'walking':
      case 'photos':
        Alert.alert('Downloading', downloadStatus(own), [
          { text: 'Stop and delete', style: 'destructive', onPress: () => void deleteDownloads(db, [area.id]) },
          { text: 'OK', style: 'cancel' },
        ]);
        return;
      case 'done':
        Alert.alert('Saved on this phone', downloadStatus(own), [
          { text: 'Update', onPress: () => void start() },
          { text: 'Delete', style: 'destructive', onPress: remove },
          { text: 'Cancel', style: 'cancel' },
        ]);
        return;
      case 'failed':
        Alert.alert('Download failed', downloadStatus(own), [
          { text: 'Retry', onPress: () => void start() },
          { text: 'Delete', style: 'destructive', onPress: remove },
          { text: 'Cancel', style: 'cancel' },
        ]);
        return;
    }
  };

  const { name, label, tint } = icon(download);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={Spacing.two} onPress={onPress}>
      <SymbolView name={name} tintColor={tint === 'primary' ? theme.primary : theme.text} size={24} />
    </Pressable>
  );
}

function icon(download: Download | null): { name: SymbolViewProps['name']; label: string; tint: 'primary' | 'text' } {
  if (!download) return { name: { ios: 'arrow.down.circle', android: 'download' }, label: 'Download for offline', tint: 'text' };
  if (download.state === 'done') {
    return { name: { ios: 'arrow.down.circle.fill', android: 'download_done' }, label: 'Downloaded', tint: 'primary' };
  }
  if (download.state === 'failed') {
    return { name: { ios: 'exclamationmark.circle', android: 'error' }, label: 'Download failed', tint: 'text' };
  }
  return { name: { ios: 'arrow.down.circle.dotted', android: 'downloading' }, label: 'Downloading', tint: 'primary' };
}
