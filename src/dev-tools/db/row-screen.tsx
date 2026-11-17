import { useSQLiteContext } from 'expo-sqlite';
import { Alert, Pressable, ScrollView, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { deleteRow, formatValue, getRow } from '@/dev-tools/db/introspect';
import { DevHeader, useDevNav } from '@/dev-tools/navigation';
import { useDbQuery } from '@/hooks/use-db-query';

export function RowScreen({ table, rowid }: { table: string; rowid: number }) {
  const db = useSQLiteContext();
  const { pop } = useDevNav();
  const { data: row } = useDbQuery((db) => getRow(db, table, rowid), [table], `${table}:${rowid}`);

  const confirmDelete = () =>
    Alert.alert(`Delete row ${rowid} from ${table}?`, 'This writes to the app database and cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await deleteRow(db, table, rowid);
          pop();
        },
      },
    ]);

  return (
    <>
      <DevHeader title={`${table} #${rowid}`} />
      {row === null ? (
        <ThemedText themeColor="textSecondary" style={styles.missing}>
          Row no longer exists.
        </ThemedText>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {row &&
            Object.entries(row).map(([column, value]) => (
              <ThemedView key={column} type="backgroundElement" style={styles.field}>
                <ThemedText type="smallBold">{column}</ThemedText>
                <ThemedText
                  type="code"
                  selectable
                  themeColor={value === null ? 'textSecondary' : undefined}>
                  {formatValue(value, true)}
                </ThemedText>
              </ThemedView>
            ))}
          {row && (
            <Pressable accessibilityRole="button" onPress={confirmDelete} style={styles.delete}>
              <ThemedText type="smallBold" themeColor="danger">
                Delete row
              </ThemedText>
            </Pressable>
          )}
        </ScrollView>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  content: { gap: Spacing.two, padding: Spacing.three },
  field: { gap: Spacing.one, padding: Spacing.three, borderRadius: Spacing.three },
  missing: { padding: Spacing.three },
  delete: { alignItems: 'center', padding: Spacing.three },
});
