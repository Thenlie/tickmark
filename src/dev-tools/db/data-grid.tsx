import { FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { formatValue, ROWID, type Row } from '@/dev-tools/db/introspect';
import { useTheme } from '@/hooks/use-theme';

const COLUMN_WIDTH = 140;
const ROWID_WIDTH = 64;

/** Scrolls both ways: a vertical list of rows inside a horizontal scroller. */
export function DataGrid({
  columns,
  rows,
  onPressRow,
  onEndReached,
}: {
  columns: string[];
  rows: Row[];
  onPressRow?: (row: Row) => void;
  onEndReached?: () => void;
}) {
  const theme = useTheme();
  const hasRowid = rows[0]?.[ROWID] !== undefined;

  return (
    <ScrollView horizontal style={styles.fill} contentContainerStyle={styles.grow}>
      <View style={styles.fill}>
        <ThemedView type="backgroundElement" style={[styles.row, { borderColor: theme.backgroundSelected }]}>
          {hasRowid && <Cell width={ROWID_WIDTH} value="rowid" header />}
          {columns.map((c) => (
            <Cell key={c} width={COLUMN_WIDTH} value={c} header />
          ))}
        </ThemedView>
        <FlatList
          data={rows}
          keyExtractor={(row, i) => String(row[ROWID] ?? i)}
          onEndReached={onEndReached}
          onEndReachedThreshold={0.5}
          ListEmptyComponent={
            <ThemedText type="small" themeColor="textSecondary" style={styles.empty}>
              No rows
            </ThemedText>
          }
          renderItem={({ item }) => (
            <Pressable disabled={!onPressRow} onPress={() => onPressRow?.(item)}>
              {({ pressed }) => (
                <ThemedView
                  type={pressed ? 'backgroundSelected' : 'background'}
                  style={[styles.row, { borderColor: theme.backgroundElement }]}>
                  {hasRowid && <Cell width={ROWID_WIDTH} value={item[ROWID]} />}
                  {columns.map((c) => (
                    <Cell key={c} width={COLUMN_WIDTH} value={item[c]} />
                  ))}
                </ThemedView>
              )}
            </Pressable>
          )}
        />
      </View>
    </ScrollView>
  );
}

function Cell({ width, value, header }: { width: number; value: unknown; header?: boolean }) {
  const isNull = !header && (value === null || value === undefined);
  return (
    <ThemedText
      type={header ? 'smallBold' : 'code'}
      themeColor={isNull ? 'textSecondary' : undefined}
      numberOfLines={1}
      style={[styles.cell, { width }]}>
      {header ? String(value) : formatValue(value)}
    </ThemedText>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  grow: { flexGrow: 1 },
  row: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  cell: { paddingHorizontal: Spacing.two, paddingVertical: Spacing.two },
  empty: { padding: Spacing.three },
});
