import { useSQLiteContext } from 'expo-sqlite';
import { FlatList, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { getUserVersion, listTableNames, listTables } from '@/dev-tools/db/introspect';
import { DevHeader, DevListItem, useDevNav } from '@/dev-tools/navigation';
import { useDbQuery } from '@/hooks/use-db-query';

export function TablesScreen() {
  const db = useSQLiteContext();
  const { push } = useDevNav();
  // Schema changes don't fire change events, so names load once; counts follow row changes.
  const { data: names } = useDbQuery(listTableNames, [], 'names');
  const { data: tables } = useDbQuery(listTables, names ?? [], names?.join(',') ?? '');
  const { data: version } = useDbQuery(getUserVersion, [], 'version');

  return (
    <>
      <DevHeader title="SQLite database" />
      <FlatList
        data={tables ?? []}
        keyExtractor={(t) => t.name}
        ListHeaderComponent={
          <ThemedView type="backgroundElement" style={styles.info}>
            <ThemedText type="small">Schema version (user_version): {version ?? '…'}</ThemedText>
            <ThemedText type="code" selectable themeColor="textSecondary">
              {db.databasePath}
            </ThemedText>
          </ThemedView>
        }
        renderItem={({ item }) => (
          <DevListItem
            title={item.type === 'view' ? `${item.name} (view)` : item.name}
            detail={`${item.rowCount} rows ›`}
            onPress={() => push({ name: 'table', table: item.name })}
          />
        )}
      />
    </>
  );
}

const styles = StyleSheet.create({
  info: {
    gap: Spacing.one,
    padding: Spacing.three,
    margin: Spacing.three,
    borderRadius: Spacing.three,
  },
});
