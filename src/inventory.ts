import type { MigrationEntry, Priority } from './types.js';

export class InventoryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InventoryError';
  }
}

const OLD_COLUMNS = ['old', 'old_url', 'from', 'source', 'url'];
const EXPECTED_COLUMNS = ['expected', 'expected_url', 'to', 'target', 'new', 'new_url'];
const PRIORITIES: Priority[] = ['high', 'normal', 'low'];

/** Minimal RFC 4180 CSV parser (quotes, escaped quotes, CRLF). */
export function parseCsv(source: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i]!;
    if (quoted) {
      if (c === '"' && source[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') {
        quoted = false;
      } else {
        field += c;
      }
    } else if (c === '"') {
      quoted = true;
    } else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && source[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += c;
    }
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== '') && !r[0]?.trim().startsWith('#'));
}

function normalizePriority(value: string | undefined): Priority | undefined {
  const v = value?.trim().toLowerCase();
  return v && (PRIORITIES as string[]).includes(v) ? (v as Priority) : undefined;
}

function clean(entry: MigrationEntry): MigrationEntry {
  const out: MigrationEntry = { old: entry.old.trim() };
  if (entry.expected?.trim()) out.expected = entry.expected.trim();
  if (entry.label?.trim()) out.label = entry.label.trim();
  if (entry.priority) out.priority = entry.priority;
  return out;
}

/**
 * Parse an inventory in any supported format:
 * - CSV with a header row (`old,expected,label,priority`; common aliases accepted)
 * - JSON array of entries or plain URL strings
 * - plain text, one URL per line (no expected targets)
 */
export function parseInventory(source: string): MigrationEntry[] {
  const text = source.replace(/^﻿/, '').trim();
  if (!text) throw new InventoryError('Inventory is empty.');

  if (text.startsWith('[')) {
    const data = JSON.parse(text) as Array<string | MigrationEntry>;
    return data.map((item, i) => {
      if (typeof item === 'string') return { old: item };
      if (!item || typeof item.old !== 'string') throw new InventoryError(`JSON entry ${i + 1} needs an "old" string.`);
      return clean({ ...item, priority: normalizePriority(item.priority) });
    });
  }

  const firstLine = text.split(/\r?\n/, 1)[0]!.toLowerCase();
  if (!firstLine.includes(',')) {
    return text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'))
      .map((old) => ({ old }));
  }

  const [header, ...rows] = parseCsv(text);
  if (!header) throw new InventoryError('CSV inventory has no header row.');
  const cols = header.map((h) => h.trim().toLowerCase());
  const oldIdx = cols.findIndex((c) => OLD_COLUMNS.includes(c));
  if (oldIdx < 0) throw new InventoryError(`CSV header needs an "old" column (got: ${header.join(', ')}).`);
  const expIdx = cols.findIndex((c) => EXPECTED_COLUMNS.includes(c));
  const labelIdx = cols.indexOf('label');
  const prioIdx = cols.indexOf('priority');

  return rows.map((r, i) => {
    const old = r[oldIdx]?.trim();
    if (!old) throw new InventoryError(`CSV row ${i + 2} has no old URL.`);
    return clean({
      old,
      expected: expIdx >= 0 ? r[expIdx] : undefined,
      label: labelIdx >= 0 ? r[labelIdx] : undefined,
      priority: normalizePriority(prioIdx >= 0 ? r[prioIdx] : undefined),
    });
  });
}

/** Serialize entries as CSV with a header row. */
export function formatInventoryCsv(entries: MigrationEntry[]): string {
  const esc = (v = '') => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = ['old,expected,label,priority'];
  for (const e of entries) lines.push([e.old, e.expected, e.label, e.priority].map(esc).join(','));
  return lines.join('\n') + '\n';
}
