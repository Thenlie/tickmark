import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { FormInput } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { DataGrid } from '@/dev-tools/db/data-grid';
import { getRows, getSchema, ROWID, type Schema } from '@/dev-tools/db/introspect';
import { DevHeader, useDevNav } from '@/dev-tools/navigation';
import { useDbQuery } from '@/hooks/use-db-query';

const PAGE_SIZE = 50;

export function TableScreen({ table }: { table: string }) {
  const [tab, setTab] = useState<'rows' | 'schema'>('rows');

  return (
    <>
      <DevHeader title={table} />
      <View style={styles.tabs}>
        <Chip label="Rows" selected={tab === 'rows'} onPress={() => setTab('rows')} />
        <Chip label="Schema" selected={tab === 'schema'} onPress={() => setTab('schema')} />
      </View>
      {tab === 'rows' ? <RowsTab table={table} /> : <SchemaTab table={table} />}
    </>
  );
}

function RowsTab({ table }: { table: string }) {
  const { push } = useDevNav();
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [filterColumn, setFilterColumn] = useState<string | null>(null);
  const [filterValue, setFilterValue] = useState('');
  const filter = filterColumn ? { column: filterColumn, value: filterValue } : undefined;

  const { data } = useDbQuery(
    (db) => getRows(db, table, { limit, filter }),
    [table],
    `${table}:${limit}:${filterColumn}:${filterValue}`,
  );

  if (!data) return null;
  const { columns, rows } = data;
  const canDrill = data.table.type === 'table';

  return (
    <>
      <View style={styles.filter}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          <Chip label="No filter" selected={!filterColumn} onPress={() => setFilterColumn(null)} />
          {columns.map((c) => (
            <Chip key={c} label={c} selected={filterColumn === c} onPress={() => setFilterColumn(c)} />
          ))}
        </ScrollView>
        {filterColumn && (
          <FormInput
            placeholder={`${filterColumn} contains…`}
            value={filterValue}
            onChangeText={setFilterValue}
            autoCapitalize="none"
            autoCorrect={false}
          />
        )}
        <ThemedText type="small" themeColor="textSecondary">
          Showing {rows.length} of {data.table.rowCount}
          {filter?.value ? ' (filtered)' : ''}
        </ThemedText>
      </View>
      <DataGrid
        columns={columns}
        rows={rows}
        onPressRow={canDrill ? (row) => push({ name: 'row', table, rowid: row[ROWID] as number }) : undefined}
        onEndReached={() => {
          if (rows.length >= limit) setLimit((l) => l + PAGE_SIZE);
        }}
      />
    </>
  );
}

function SchemaTab({ table }: { table: string }) {
  const db = useSQLiteContext();
  const [schema, setSchema] = useState<Schema | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Schema changes don't fire change events, so this loads once per mount.
  useEffect(() => {
    let cancelled = false;
    getSchema(db, table).then(
      (s) => !cancelled && setSchema(s),
      (e: unknown) => !cancelled && setError(String(e)),
    );
    return () => {
      cancelled = true;
    };
  }, [db, table]);

  if (error) return <ThemedText style={styles.section}>{error}</ThemedText>;
  if (!schema) return null;

  return (
    <ScrollView contentContainerStyle={styles.schema}>
      <Section title="Columns">
        {schema.columns.map((c) => (
          <ThemedText key={c.cid} type="code">
            {c.name} {c.type || 'ANY'}
            {c.pk ? ' PRIMARY KEY' : ''}
            {c.notnull ? ' NOT NULL' : ''}
            {c.dflt_value !== null ? ` DEFAULT ${c.dflt_value}` : ''}
          </ThemedText>
        ))}
      </Section>
      <Section title="Indexes">
        {schema.indexes.length === 0 && <None />}
        {schema.indexes.map((i) => (
          <ThemedText key={i.name} type="code">
            {i.name} ({i.columns.join(', ')}){i.unique ? ' UNIQUE' : ''} [{i.origin}]
          </ThemedText>
        ))}
      </Section>
      <Section title="Foreign keys">
        {schema.foreignKeys.length === 0 && <None />}
        {schema.foreignKeys.map((f) => (
          <ThemedText key={`${f.from}:${f.table}:${f.to}`} type="code">
            {f.from} → {f.table}.{f.to} ON DELETE {f.on_delete}
          </ThemedText>
        ))}
      </Section>
      <Section title="SQL">
        <ThemedText type="code" selectable>
          {schema.sql?.trim() ?? '(none)'}
        </ThemedText>
      </Section>
    </ScrollView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <ThemedView type="backgroundElement" style={styles.section}>
      <ThemedText type="smallBold">{title}</ThemedText>
      {children}
    </ThemedView>
  );
}

function None() {
  return (
    <ThemedText type="small" themeColor="textSecondary">
      None
    </ThemedText>
  );
}

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress}>
      <ThemedView type={selected ? 'backgroundSelected' : 'backgroundElement'} style={styles.chip}>
        <ThemedText type={selected ? 'smallBold' : 'small'}>{label}</ThemedText>
      </ThemedView>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', gap: Spacing.two, padding: Spacing.three, paddingBottom: 0 },
  filter: { gap: Spacing.two, padding: Spacing.three },
  chips: { gap: Spacing.two },
  chip: { paddingHorizontal: Spacing.three, paddingVertical: Spacing.one, borderRadius: Spacing.four },
  schema: { gap: Spacing.three, padding: Spacing.three },
  section: { gap: Spacing.one, padding: Spacing.three, borderRadius: Spacing.three },
});
