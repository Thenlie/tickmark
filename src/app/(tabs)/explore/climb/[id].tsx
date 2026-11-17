import { useNetworkState } from 'expo-network';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { SYSTEM_LABELS } from '@/climb/grades';
import { DISCIPLINE_LABELS, SAFETY_LABELS } from '@/climb/labels';
import type { Discipline, GradeSystem, Safety } from '@/climb/types';
import { RemotePhotoStrip, type PhotoGroup } from '@/components/remote-photo-strip';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { getArea } from '@/db/areas';
import { getRemoteClimb } from '@/db/remote-climbs';
import { useDbQuery } from '@/hooks/use-db-query';
import { logError } from '@/log';
import { useTheme } from '@/hooks/use-theme';
import { refreshClimb } from '@/openbeta/area-cache';
import type { RemoteGrades } from '@/openbeta/queries';

const DAY_MS = 24 * 60 * 60 * 1000;

/** An OpenBeta climb, read from the local cache and refreshed in the background when online. */
export default function ExploreClimbScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useSQLiteContext();
  const theme = useTheme();
  const network = useNetworkState();
  const online = network.isInternetReachable !== false && network.isConnected !== false;

  const { data } = useDbQuery(
    async (db) => {
      const cached = await getRemoteClimb(db, id);
      const area = cached?.areaId ? await getArea(db, cached.areaId) : null;
      return cached && { ...cached, area };
    },
    ['remote_climbs', 'areas'],
    id,
  );

  useEffect(() => {
    if (!online) return;
    void getRemoteClimb(db, id).then((cached) => {
      // Climbs cached before photos were fetched have no `media` yet.
      if (!cached || cached.climb.media === undefined || Date.now() - cached.fetchedAt > DAY_MS) {
        refreshClimb(db, id).catch((e) => logError('openbeta', e, { climb: id }));
      }
    });
  }, [db, online, id]);

  const climb = data?.climb;
  if (!climb) {
    return (
      <ThemedView style={styles.flex}>
        <Stack.Screen options={{ title: '' }} />
        {data === null && (
          <ThemedText themeColor="textSecondary" style={styles.empty}>
            {online ? 'Loading from OpenBeta…' : 'This climb is not saved on this phone yet. Check back when you have signal.'}
          </ThemedText>
        )}
      </ThemedView>
    );
  }

  const grades = gradeList(climb.grades);
  const disciplines = Object.entries(climb.type ?? {})
    .filter(([, on]) => on)
    .map(([d]) => DISCIPLINE_LABELS[d as Discipline] ?? d);
  const facts = [
    ...disciplines,
    climb.safety && climb.safety !== 'UNSPECIFIED' ? (SAFETY_LABELS[climb.safety as Safety] ?? climb.safety) : null,
    known(climb.length) ? `${climb.length} m` : null,
    known(climb.boltsCount) ? `${climb.boltsCount} bolts` : null,
  ].filter((f): f is string => !!f);
  const pitches = [...(climb.pitches ?? [])].sort((a, b) => a.pitchNumber - b.pitchNumber);
  const text = [
    { title: 'Description', body: climb.content?.description },
    { title: 'Approach', body: climb.content?.location },
    { title: 'Protection', body: climb.content?.protection },
    { title: 'First ascent', body: climb.fa },
  ].filter((t) => t.body?.trim());
  const photoGroups: PhotoGroup[] = [
    { title: 'Photos', photos: climb.media ?? [] },
    { title: `From ${data.area?.name ?? 'the area'}`, photos: data.area?.media ?? [] },
  ];

  return (
    <ScrollView
      style={[styles.flex, { backgroundColor: theme.background }]}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: climb.name }} />

      {climb.pathTokens && (
        <ThemedText type="small" themeColor="textSecondary">
          {climb.pathTokens.join(' › ')}
        </ThemedText>
      )}

      {grades.length > 0 && (
        <ThemedView style={styles.grades}>
          {grades.map(({ system, grade }) => (
            <ThemedView key={system} type="backgroundElement" style={styles.grade}>
              <ThemedText type="subtitle" style={{ color: theme.primary }}>
                {grade}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {SYSTEM_LABELS[system]}
              </ThemedText>
            </ThemedView>
          ))}
        </ThemedView>
      )}

      {facts.length > 0 && <ThemedText themeColor="textSecondary">{facts.join(' · ')}</ThemedText>}

      <RemotePhotoStrip groups={photoGroups} online={online} />

      {text.map((t) => (
        <ThemedView key={t.title} style={styles.section}>
          <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionTitle}>
            {t.title.toUpperCase()}
          </ThemedText>
          <ThemedText selectable>{t.body!.trim()}</ThemedText>
        </ThemedView>
      ))}

      {pitches.length > 1 && (
        <ThemedView style={styles.section}>
          <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionTitle}>
            PITCHES
          </ThemedText>
          {pitches.map((p) => {
            const detail = [
              gradeList(p.grades)[0]?.grade,
              known(p.length) ? `${p.length} m` : null,
              known(p.boltsCount) ? `${p.boltsCount} bolts` : null,
            ].filter(Boolean);
            return (
              <ThemedView key={p.pitchNumber} type="backgroundElement" style={styles.pitch}>
                <ThemedText type="smallBold">
                  P{p.pitchNumber}
                  {detail.length > 0 && <ThemedText type="small"> {detail.join(' · ')}</ThemedText>}
                </ThemedText>
                {p.description?.trim() && <ThemedText type="small">{p.description.trim()}</ThemedText>}
              </ThemedView>
            );
          })}
        </ThemedView>
      )}
    </ScrollView>
  );
}

function known(n: number | null): n is number {
  return n != null && n > 0;
}

function gradeList(grades: RemoteGrades | null): { system: GradeSystem; grade: string }[] {
  return (Object.keys(SYSTEM_LABELS) as GradeSystem[])
    .map((system) => ({ system, grade: grades?.[system] }))
    .filter((g): g is { system: GradeSystem; grade: string } => !!g.grade);
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three },
  empty: { padding: Spacing.five, textAlign: 'center' },
  grades: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  grade: { paddingVertical: Spacing.two, paddingHorizontal: Spacing.three, borderRadius: Spacing.three },
  section: { gap: Spacing.two },
  sectionTitle: { letterSpacing: 0.6 },
  pitch: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.one },
});
