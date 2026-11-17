import { NetworkStateType, useNetworkState } from 'expo-network';
import { SymbolView } from 'expo-symbols';
import { router, Stack, useNavigation, useScrollToTop } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Platform, Pressable, SectionList, StyleSheet, View } from 'react-native';

import type { Area } from '@/climb/types';
import { DownloadButton } from '@/components/download-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import {
  getArea,
  getChildren,
  isFavoriteArea,
  listAreaClimbs,
  listFavoriteAreas,
  searchCached,
  setFavoriteArea,
  type AreaClimb,
} from '@/db/areas';
import { getDownloadForArea, listDownloads, type Download } from '@/db/downloads';
import { useDbQuery } from '@/hooks/use-db-query';
import { useTheme } from '@/hooks/use-theme';
import { refreshArea, refreshCountries, searchRemote } from '@/openbeta/area-cache';
import { downloadStatus } from '@/openbeta/download-labels';

const DAY_MS = 24 * 60 * 60 * 1000;

type Item = Area | AreaClimb | Download;
type Section =
  | { title: string; data: Area[]; showPath?: boolean }
  | { title: string; data: AreaClimb[] }
  | { title: string; data: Download[]; manage: true };

/**
 * Browses the OpenBeta area tree from the local cache: countries at the top, then
 * sub-areas, then the climbs in a crag. Refreshes from OpenBeta in the background
 * when online; offline it shows whatever has been cached. The top level (no `areaId`)
 * lists downloaded and favorite areas and has an area search; area screens have
 * download and favorite toggles.
 */
export function AreaBrowser({ areaId }: { areaId: string | null }) {
  const db = useSQLiteContext();
  const theme = useTheme();
  const network = useNetworkState();
  const online = network.isInternetReachable !== false && network.isConnected !== false;
  const cellular = network.type === NetworkStateType.CELLULAR;
  const [query, setQuery] = useState('');
  const q = areaId ? '' : query.trim();
  const searching = q.length >= 2;
  const listRef = useRef<SectionList<Item, Section>>(null);
  // Re-tapping the Explore tab scrolls the root list back to the top. iOS native tabs do
  // this themselves (the list must be the screen's first native child for them to find it),
  // so only Android needs it. SectionList's ref type doesn't match what useScrollToTop
  // accepts, so hand it a thin wrapper.
  const scrollTarget = useRef({
    scrollToTop: () => {
      if (Platform.OS !== 'android') return;
      listRef.current?.getScrollResponder()?.scrollTo({ y: 0, animated: true });
    },
  });
  useScrollToTop(scrollTarget);

  // Outcome of the latest OpenBeta request for this screen, keyed so a result for a
  // previous area or query is ignored. No entry yet means a request is pending or about
  // to start (when online).
  const key = `${areaId ?? ''}|${q}`;
  const [remote, setRemote] = useState<{ key: string; status: 'done' | 'failed' } | null>(null);
  const remoteStatus = remote?.key === key ? remote.status : null;
  const { data, reload } = useDbQuery<{
    area: Area | null;
    favorite: boolean;
    download: Download | null;
    sections: Section[];
  }>(
    async (db) => {
      if (searching) {
        const results = (await searchCached(db, q)).filter(hasClimbs);
        const sections = results.length > 0 ? [{ title: 'Results', data: results, showPath: true }] : [];
        return { area: null, favorite: false, download: null, sections };
      }
      const [area, favorite, download, downloads, favorites, children, climbs] = await Promise.all([
        areaId ? getArea(db, areaId) : Promise.resolve(null),
        areaId ? isFavoriteArea(db, areaId) : Promise.resolve(false),
        areaId ? getDownloadForArea(db, areaId) : Promise.resolve(null),
        areaId ? Promise.resolve([]) : listDownloads(db),
        areaId ? Promise.resolve([]) : listFavoriteAreas(db),
        getChildren(db, areaId),
        areaId ? listAreaClimbs(db, areaId) : Promise.resolve([]),
      ]);
      const sections: Section[] = [
        { title: 'Downloaded', data: downloads, manage: true },
        { title: 'Favorites', data: favorites, showPath: true },
        { title: areaId ? 'Areas' : 'Countries', data: children.filter(hasClimbs) },
        { title: 'Climbs', data: climbs },
      ];
      return { area, favorite, download, sections: sections.filter((s) => s.data.length > 0) };
    },
    ['areas', 'area_climbs', 'favorite_areas', 'downloads', 'download_areas', 'download_media', 'downloaded_media'],
    key,
  );

  // The status is set only after the list has reloaded with what the request wrote, so
  // the empty message never shows "no results" over data that is about to appear.
  const track = useEffectEvent((k: string, request: Promise<void>) =>
    request
      .then(
        () => 'done' as const,
        () => 'failed' as const,
      )
      .then(async (status) => {
        await reload();
        setRemote({ key: k, status });
      }),
  );

  // Errors are expected offline; the cache is still shown.
  useEffect(() => {
    if (!online) return;
    const k = `${areaId ?? ''}|`;
    if (!areaId) {
      void getChildren(db, null).then((roots) => {
        // Countries cached before climb totals were stored have none; refetch to get them.
        if (roots.length === 0 || roots.some((r) => r.totalClimbs == null)) void track(k, refreshCountries(db));
      });
      return;
    }
    void getArea(db, areaId).then((a) => {
      if (!a?.childrenFetchedAt || Date.now() - a.childrenFetchedAt > DAY_MS) {
        void track(k, refreshArea(db, areaId));
      }
    });
  }, [db, online, areaId]);

  useEffect(() => {
    if (!online || !searching) return;
    const t = setTimeout(() => void track(`|${q}`, searchRemote(db, q)), 400);
    return () => clearTimeout(t);
  }, [db, online, searching, q]);

  // No wrapping view: the SectionList must be the screen's first native child so the iOS
  // large title collapses on scroll and native tab scroll-to-top can find it.
  return (
    <>
      {areaId ? (
        <Stack.Screen
          options={{
            title: data?.area?.name ?? '',
            headerRight: () =>
              data?.area && (
                <View style={styles.headerButtons}>
                  <DownloadButton area={data.area} download={data.download} online={online} cellular={cellular} />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={data.favorite ? 'Remove from favorites' : 'Add to favorites'}
                    accessibilityState={{ selected: data.favorite }}
                    hitSlop={Spacing.two}
                    onPress={() => setFavoriteArea(db, areaId, !data.favorite)}>
                    <SymbolView
                      name={
                        data.favorite
                          ? { ios: 'heart.fill', android: 'favorite' }
                          : { ios: 'heart', android: 'favorite_border' }
                      }
                      tintColor={data.favorite ? theme.primary : theme.text}
                      size={24}
                    />
                  </Pressable>
                </View>
              ),
          }}
        />
      ) : (
        <Stack.SearchBar
          placeholder="Search areas"
          autoCapitalize="none"
          onChangeText={(e) => setQuery(e.nativeEvent.text)}
          onCancelButtonPress={() => setQuery('')}
        />
      )}
      <SectionList<Item, Section>
        ref={listRef}
        style={{ flex: 1, backgroundColor: theme.background }}
        sections={data?.sections ?? []}
        keyExtractor={(item) => ('climbId' in item ? item.climbId : 'state' in item ? `download-${item.areaId}` : item.id)}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        stickySectionHeadersEnabled={false}
        ListHeaderComponent={
          <ThemedView style={styles.header}>
            {data?.area && data.area.pathTokens.length > 1 && <Breadcrumbs area={data.area} />}
            {!online && (
              <ThemedText type="small" themeColor="textSecondary">
                Offline. Showing areas saved on this phone.
              </ThemedText>
            )}
          </ThemedView>
        }
        renderSectionHeader={({ section }) => (
          <View style={styles.sectionHeader}>
            <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionTitleText}>
              {section.title.toUpperCase()}
            </ThemedText>
            {'manage' in section && (
              <Pressable
                accessibilityRole="button"
                hitSlop={Spacing.two}
                onPress={() => router.push('/explore/downloads')}
                style={({ pressed }) => pressed && styles.pressed}>
                <ThemedText type="smallBold" style={{ color: theme.primary }}>
                  Manage
                </ThemedText>
              </Pressable>
            )}
          </View>
        )}
        renderItem={({ item, section }) =>
          'state' in item ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/explore/[id]', params: { id: item.areaId } })}
              style={({ pressed }) => pressed && styles.pressed}>
              <ThemedView type="backgroundElement" style={styles.row}>
                <ThemedView type="backgroundElement" style={styles.rowText}>
                  <ThemedText numberOfLines={1}>{item.name ?? 'Area'}</ThemedText>
                  <ThemedText
                    type="small"
                    numberOfLines={1}
                    style={{ color: item.state === 'failed' ? theme.danger : theme.textSecondary }}>
                    {downloadStatus(item)}
                  </ThemedText>
                </ThemedView>
                <ThemedText type="small" themeColor="textSecondary">
                  ›
                </ThemedText>
              </ThemedView>
            </Pressable>
          ) : 'climbId' in item ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/explore/climb/[id]', params: { id: item.climbId } })}
              style={({ pressed }) => pressed && styles.pressed}>
              <ThemedView type="backgroundElement" style={styles.row}>
                <ThemedText numberOfLines={1} style={styles.rowText}>
                  {item.name}
                </ThemedText>
                {item.grade && (
                  <ThemedText type="smallBold" style={{ color: theme.primary }}>
                    {item.grade}
                  </ThemedText>
                )}
              </ThemedView>
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/explore/[id]', params: { id: item.id } })}
              style={({ pressed }) => pressed && styles.pressed}>
              <ThemedView type="backgroundElement" style={styles.row}>
                <ThemedView type="backgroundElement" style={styles.rowText}>
                  <ThemedText numberOfLines={1}>{item.name}</ThemedText>
                  {'showPath' in section && section.showPath && item.pathTokens.length > 1 && (
                    <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                      {item.pathTokens.slice(0, -1).join(' › ')}
                    </ThemedText>
                  )}
                </ThemedView>
                <ThemedText type="small" style={{ color: item.isLeaf ? theme.primary : theme.textSecondary }}>
                  {item.isLeaf ? (item.isBoulder ? 'Boulder' : 'Crag') : '›'}
                </ThemedText>
              </ThemedView>
            </Pressable>
          )
        }
        ListEmptyComponent={
          data ? (
            <ThemedText themeColor="textSecondary" style={styles.empty}>
              {emptyMessage({ searching, online, remoteStatus, loaded: !!data.area?.childrenFetchedAt, areaId })}
            </ThemedText>
          ) : undefined
        }
      />
    </>
  );
}

/**
 * The area's parents, each tappable. Tapping one pops back to that area's screen when it's
 * already in the stack, and pushes it otherwise (e.g. when this area was opened from search
 * or favorites).
 */
function Breadcrumbs({ area }: { area: Area }) {
  const navigation = useNavigation();
  const theme = useTheme();
  const names = area.pathTokens.slice(0, -1);
  // `ancestors` and `pathTokens` both run root → parent; only link them when they line up.
  const ids = area.ancestors.length === names.length ? area.ancestors : null;

  const open = (id: string) => {
    // Pop by count: `router.dismissTo` matches stack screens by route name only, so it
    // would just swap the params of the current `[id]` screen.
    const state = navigation.getState();
    const routes = state?.routes.slice(0, state.index + 1) ?? [];
    const target = routes.findLastIndex((r) => (r.params as { id?: string } | undefined)?.id === id);
    if (target !== -1) router.dismiss(routes.length - 1 - target);
    else router.push({ pathname: '/explore/[id]', params: { id } });
  };

  return (
    <View style={styles.breadcrumbs}>
      {names.map((name, i) => (
        <View key={i} style={styles.breadcrumb}>
          {i > 0 && (
            <ThemedText type="small" themeColor="textSecondary">
              ›
            </ThemedText>
          )}
          {ids ? (
            <Pressable
              accessibilityRole="link"
              hitSlop={Spacing.two}
              onPress={() => open(ids[i])}
              style={({ pressed }) => pressed && styles.pressed}>
              <ThemedText type="small" style={{ color: theme.primary }}>
                {name}
              </ThemedText>
            </Pressable>
          ) : (
            <ThemedText type="small" themeColor="textSecondary">
              {name}
            </ThemedText>
          )}
        </View>
      ))}
    </View>
  );
}

/** Hides areas OpenBeta reports as having no climbs. Unknown totals are shown. */
function hasClimbs(area: Area): boolean {
  return area.totalClimbs !== 0;
}

function emptyMessage({
  searching,
  online,
  remoteStatus,
  loaded,
  areaId,
}: {
  searching: boolean;
  online: boolean;
  remoteStatus: 'done' | 'failed' | null;
  loaded: boolean;
  areaId: string | null;
}): string {
  if (searching) {
    if (remoteStatus === 'done') return 'No areas match on OpenBeta.';
    if (remoteStatus === 'failed') return "No saved areas match, and OpenBeta couldn't be reached.";
    return online ? 'Searching OpenBeta…' : 'No saved areas match. Search OpenBeta again when you have signal.';
  }
  if (remoteStatus === 'done' || loaded) {
    return areaId ? 'OpenBeta has no areas or climbs here yet.' : 'No countries found on OpenBeta.';
  }
  if (remoteStatus === 'failed') return "Couldn't load from OpenBeta. Try again later.";
  return online ? 'Loading from OpenBeta…' : 'Nothing saved for this area yet. Check back when you have signal.';
}

const styles = StyleSheet.create({
  content: { padding: Spacing.four, gap: Spacing.two },
  header: { gap: Spacing.two },
  breadcrumbs: { flexDirection: 'row', flexWrap: 'wrap', rowGap: Spacing.one },
  breadcrumb: { flexDirection: 'row', gap: Spacing.one, marginRight: Spacing.one },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: Spacing.three,
    marginBottom: Spacing.one,
  },
  sectionTitleText: { letterSpacing: 0.6 },
  headerButtons: { flexDirection: 'row', alignItems: 'center', gap: Spacing.four },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: Spacing.three,
    marginBottom: Spacing.two,
  },
  rowText: { flex: 1, gap: Spacing.half },
  empty: { paddingVertical: Spacing.five, textAlign: 'center' },
  pressed: { opacity: 0.7 },
});
