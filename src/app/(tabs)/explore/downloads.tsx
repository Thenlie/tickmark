import { SymbolView } from 'expo-symbols';
import { router, Stack } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { deleteDownloads, downloadedBytes, listDownloads, startDownload, type Download } from '@/db/downloads';
import { useDbQuery } from '@/hooks/use-db-query';
import { useTheme } from '@/hooks/use-theme';
import { downloadStatus, formatBytes } from '@/openbeta/download-labels';
import { logError } from '@/log';
import { runDownloads } from '@/openbeta/download-queue';

/** Every downloaded area, with its size, to update or delete them in bulk. */
export default function DownloadsScreen() {
  const db = useSQLiteContext();
  const theme = useTheme();
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const { data } = useDbQuery(
    async (db) => {
      const [downloads, bytes] = await Promise.all([listDownloads(db), downloadedBytes(db)]);
      return { downloads, bytes };
    },
    ['downloads', 'download_areas', 'download_media', 'downloaded_media', 'areas'],
    'downloads',
  );
  const downloads = data?.downloads ?? [];
  // Drop selections for downloads that no longer exist.
  const chosen = downloads.filter((d) => selected.has(d.areaId)).map((d) => d.areaId);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const confirmDelete = (ids: string[]) => {
    const what = ids.length === 1 ? 'this download' : `${ids.length} downloads`;
    Alert.alert(`Delete ${what}?`, 'Their photos will be removed from this phone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await deleteDownloads(db, ids);
          setSelected(new Set());
        },
      },
    ]);
  };

  const update = async (id: string) => {
    await startDownload(db, id);
    void runDownloads(db).catch((e) => logError('download', e));
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Downloaded',
          headerRight: () =>
            downloads.length > 0 && (
              <Pressable
                accessibilityRole="button"
                hitSlop={Spacing.two}
                onPress={() => confirmDelete(downloads.map((d) => d.areaId))}>
                <ThemedText type="smallBold" style={{ color: theme.danger }}>
                  Delete all
                </ThemedText>
              </Pressable>
            ),
        }}
      />
      <FlatList
        style={{ flex: 1, backgroundColor: theme.background }}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        data={downloads}
        keyExtractor={(d) => d.areaId}
        ListHeaderComponent={
          data && downloads.length > 0 ? (
            <ThemedText type="small" themeColor="textSecondary" style={styles.total}>
              Using {formatBytes(data.bytes)} on this phone.
            </ThemedText>
          ) : undefined
        }
        ListEmptyComponent={
          data ? (
            <ThemedText themeColor="textSecondary" style={styles.empty}>
              No downloaded areas. Use the download button on an area to save it for use without signal.
            </ThemedText>
          ) : undefined
        }
        renderItem={({ item }) => (
          <DownloadRow
            download={item}
            selected={selected.has(item.areaId)}
            onToggle={() => toggle(item.areaId)}
            onUpdate={() => void update(item.areaId)}
          />
        )}
      />
      {chosen.length > 0 && (
        <ThemedView type="backgroundElement" style={styles.bar}>
          <Pressable
            accessibilityRole="button"
            onPress={() => confirmDelete(chosen)}
            style={({ pressed }) => [styles.barButton, { backgroundColor: theme.danger }, pressed && styles.pressed]}>
            <ThemedText type="smallBold" style={styles.barButtonText}>
              Delete {chosen.length === 1 ? '1 download' : `${chosen.length} downloads`}
            </ThemedText>
          </Pressable>
        </ThemedView>
      )}
    </>
  );
}

function DownloadRow({
  download,
  selected,
  onToggle,
  onUpdate,
}: {
  download: Download;
  selected: boolean;
  onToggle: () => void;
  onUpdate: () => void;
}) {
  const theme = useTheme();
  const busy = download.state === 'walking' || download.state === 'photos';
  return (
    <ThemedView type="backgroundElement" style={styles.row}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: selected }}
        accessibilityLabel={`Select ${download.name ?? 'area'}`}
        hitSlop={Spacing.two}
        onPress={onToggle}>
        <SymbolView
          name={
            selected
              ? { ios: 'checkmark.circle.fill', android: 'check_box' }
              : { ios: 'circle', android: 'check_box_outline_blank' }
          }
          tintColor={selected ? theme.primary : theme.textSecondary}
          size={24}
        />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push({ pathname: '/explore/[id]', params: { id: download.areaId } })}
        style={({ pressed }) => [styles.rowText, pressed && styles.pressed]}>
        <ThemedText numberOfLines={1}>{download.name ?? 'Area'}</ThemedText>
        {download.pathTokens.length > 1 && (
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
            {download.pathTokens.slice(0, -1).join(' › ')}
          </ThemedText>
        )}
        <ThemedText
          type="small"
          numberOfLines={2}
          style={{ color: download.state === 'failed' ? theme.danger : theme.textSecondary }}>
          {downloadStatus(download)}
        </ThemedText>
      </Pressable>
      {!busy && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={download.state === 'failed' ? 'Retry download' : 'Update download'}
          hitSlop={Spacing.two}
          onPress={onUpdate}
          style={({ pressed }) => pressed && styles.pressed}>
          <ThemedText type="smallBold" style={{ color: theme.primary }}>
            {download.state === 'failed' ? 'Retry' : 'Update'}
          </ThemedText>
        </Pressable>
      )}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.four, gap: Spacing.two },
  total: { marginBottom: Spacing.two },
  empty: { paddingVertical: Spacing.five, textAlign: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: Spacing.three,
  },
  rowText: { flex: 1, gap: Spacing.half },
  bar: { padding: Spacing.four, paddingBottom: Spacing.five },
  barButton: { padding: Spacing.three, borderRadius: Spacing.three, alignItems: 'center' },
  barButtonText: { color: '#fff' },
  pressed: { opacity: 0.7 },
});
