import { registerDevMenuItems } from 'expo-dev-menu';
import { useEffect, useState } from 'react';
import { Modal, Platform, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedView } from '@/components/themed-view';
import { RowScreen } from '@/dev-tools/db/row-screen';
import { TableScreen } from '@/dev-tools/db/table-screen';
import { TablesScreen } from '@/dev-tools/db/tables-screen';
import { HomeScreen } from '@/dev-tools/home-screen';
import { DevNavProvider, type DevRoute } from '@/dev-tools/navigation';

/**
 * Developer tools, opened from the dev menu ("Dev tools"). Only mount this behind a literal
 * `__DEV__` check so Metro strips it, and everything it imports, from production bundles.
 * Must render inside `SQLiteProvider`.
 */
export function DevTools() {
  const [stack, setStack] = useState<DevRoute[] | null>(null);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    void registerDevMenuItems([
      { name: 'Dev tools', callback: () => setStack([{ name: 'home' }]), shouldCollapse: true },
    ]);
  }, []);

  if (!stack) return null;

  const close = () => setStack(null);
  const pop = () => setStack((s) => (s && s.length > 1 ? s.slice(0, -1) : null));
  const nav = {
    push: (route: DevRoute) => setStack((s) => [...(s ?? []), route]),
    pop,
    close,
    canGoBack: stack.length > 1,
  };
  const route = stack[stack.length - 1];

  return (
    <Modal
      visible
      animationType="slide"
      // iOS page sheets sit below the status bar; Android modals draw edge to edge.
      presentationStyle="pageSheet"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={pop}>
      <DevNavProvider value={nav}>
        <ThemedView
          style={[
            styles.container,
            Platform.OS === 'android' && { paddingTop: insets.top, paddingBottom: insets.bottom },
          ]}>
          <Screen route={route} />
        </ThemedView>
      </DevNavProvider>
    </Modal>
  );
}

function Screen({ route }: { route: DevRoute }) {
  switch (route.name) {
    case 'home':
      return <HomeScreen />;
    case 'tables':
      return <TablesScreen />;
    case 'table':
      return <TableScreen key={route.table} table={route.table} />;
    case 'row':
      return <RowScreen key={`${route.table}:${route.rowid}`} table={route.table} rowid={route.rowid} />;
  }
}

const styles = StyleSheet.create({
  container: { flex: 1 },
});
