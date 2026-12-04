import { describe, expect, it } from 'vitest';
import { formatInventoryCsv, InventoryError, parseCsv, parseInventory } from '../src/inventory.js';

describe('parseCsv', () => {
  it('handles quotes, escaped quotes and CRLF', () => {
    expect(parseCsv('a,b\r\n"x, y","say ""hi"""\r\n')).toEqual([
      ['a', 'b'],
      ['x, y', 'say "hi"'],
    ]);
  });
});

describe('parseInventory', () => {
  it('reads CSV with a header row', () => {
    const entries = parseInventory('old,expected,label,priority\n/a,/b,Page A,high\n/c,,,\n');
    expect(entries).toEqual([{ old: '/a', expected: '/b', label: 'Page A', priority: 'high' }, { old: '/c' }]);
  });

  it('accepts common column aliases in any order', () => {
    expect(parseInventory('label,new_url,old_url\nA,/new,/old')).toEqual([{ old: '/old', expected: '/new', label: 'A' }]);
  });

  it('reads plain text and JSON', () => {
    expect(parseInventory('# comment\n/a\n\n/b\n')).toEqual([{ old: '/a' }, { old: '/b' }]);
    expect(parseInventory('["/a", {"old": "/b", "expected": "gone", "priority": "LOW"}]')).toEqual([
      { old: '/a' },
      { old: '/b', expected: 'gone', priority: 'low' },
    ]);
  });

  it('throws helpful errors', () => {
    expect(() => parseInventory('   ')).toThrowError(InventoryError);
    expect(() => parseInventory('url_from,to\n/a,/b')).toThrowError(/"old" column/);
    expect(() => parseInventory('old,expected\n,/b')).toThrowError(/row 2/);
  });

  it('round-trips through CSV', () => {
    const entries = [{ old: '/a', expected: '/b', label: 'Has, comma', priority: 'high' as const }];
    expect(parseInventory(formatInventoryCsv(entries))).toEqual(entries);
  });
});
