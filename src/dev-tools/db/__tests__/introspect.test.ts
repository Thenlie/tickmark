import { describe, expect, it } from '@jest/globals';

import { buildRowsQuery, formatValue, quoteIdent, type TableInfo } from '../introspect';

const table: TableInfo = { name: 'climbs', type: 'table', rowCount: 0 };
const view: TableInfo = { name: 'v', type: 'view', rowCount: 0 };

describe('quoteIdent', () => {
  it('wraps in double quotes', () => {
    expect(quoteIdent('climbs')).toBe('"climbs"');
  });

  it('doubles embedded quotes', () => {
    expect(quoteIdent('a"b')).toBe('"a""b"');
    expect(quoteIdent('x"; DROP TABLE climbs; --')).toBe('"x""; DROP TABLE climbs; --"');
  });
});

describe('buildRowsQuery', () => {
  it('selects rowid and orders by it for tables', () => {
    expect(buildRowsQuery(table, { limit: 50 })).toEqual({
      sql: 'SELECT rowid AS __rowid, * FROM "climbs" ORDER BY rowid LIMIT ?',
      params: [50],
    });
  });

  it('skips rowid for views', () => {
    expect(buildRowsQuery(view, { limit: 10 })).toEqual({ sql: 'SELECT * FROM "v" LIMIT ?', params: [10] });
  });

  it('binds the filter value', () => {
    expect(buildRowsQuery(table, { limit: 50, filter: { column: 'name', value: "it's" } })).toEqual({
      sql: 'SELECT rowid AS __rowid, * FROM "climbs" WHERE CAST("name" AS TEXT) LIKE ? ORDER BY rowid LIMIT ?',
      params: ["%it's%", 50],
    });
  });

  it('ignores an empty filter', () => {
    expect(buildRowsQuery(table, { limit: 5, filter: { column: 'name', value: '' } }).params).toEqual([5]);
  });
});

describe('formatValue', () => {
  it('shows NULL for missing values', () => {
    expect(formatValue(null)).toBe('NULL');
    expect(formatValue(undefined)).toBe('NULL');
  });

  it('stringifies numbers', () => {
    expect(formatValue(1.5)).toBe('1.5');
  });

  it('summarises blobs', () => {
    expect(formatValue(new Uint8Array(3))).toBe('<blob 3 bytes>');
  });

  it('pretty-prints JSON only when asked', () => {
    expect(formatValue('["sport"]')).toBe('["sport"]');
    expect(formatValue('["sport"]', true)).toBe('[\n  "sport"\n]');
  });

  it('leaves invalid JSON alone', () => {
    expect(formatValue('[not json', true)).toBe('[not json');
  });
});
