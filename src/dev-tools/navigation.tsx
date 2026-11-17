import { createContext, use, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';

/**
 * Dev tools live in a modal outside Expo Router so they never become routes in production.
 * This is the small stack they navigate with instead.
 */
export type DevRoute =
  | { name: 'home' }
  | { name: 'tables' }
  | { name: 'table'; table: string }
  | { name: 'row'; table: string; rowid: number };

type Nav = { push: (route: DevRoute) => void; pop: () => void; close: () => void; canGoBack: boolean };

const NavContext = createContext<Nav | null>(null);

export const DevNavProvider = NavContext.Provider;

export function useDevNav(): Nav {
  const nav = use(NavContext);
  if (!nav) throw new Error('useDevNav must be used inside DevTools');
  return nav;
}

export function DevHeader({ title }: { title: string }) {
  const { pop, close, canGoBack } = useDevNav();
  return (
    <ThemedView type="backgroundElement" style={styles.header}>
      <View style={styles.side}>
        {canGoBack && <HeaderButton label="Back" onPress={pop} />}
      </View>
      <ThemedText type="smallBold" numberOfLines={1} style={styles.title}>
        {title}
      </ThemedText>
      <View style={[styles.side, styles.right]}>
        <HeaderButton label="Close" onPress={close} />
      </View>
    </ThemedView>
  );
}

function HeaderButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" hitSlop={Spacing.two} onPress={onPress}>
      <ThemedText type="small" themeColor="primary">
        {label}
      </ThemedText>
    </Pressable>
  );
}

/** A tappable list row with an optional trailing detail. */
export function DevListItem({
  title,
  detail,
  onPress,
}: {
  title: ReactNode;
  detail?: ReactNode;
  onPress?: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress}>
      {({ pressed }) => (
        <ThemedView type={pressed ? 'backgroundSelected' : 'background'} style={styles.item}>
          <ThemedText style={styles.itemTitle}>{title}</ThemedText>
          {detail !== undefined && (
            <ThemedText type="small" themeColor="textSecondary">
              {detail}
            </ThemedText>
          )}
        </ThemedView>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
  },
  side: { width: 60 },
  right: { alignItems: 'flex-end' },
  title: { flex: 1, textAlign: 'center' },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
  },
  itemTitle: { flex: 1 },
});
