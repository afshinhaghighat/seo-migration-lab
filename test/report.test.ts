import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { runMigrationCheck } from '../src/check.js';
import { loadFixture } from '../src/node/fixture.js';
import { formatReport, groupByIssue, ISSUE_TYPES } from '../src/report/index.js';
import { createFixtureTransport } from '../src/transport.js';
import type { Report } from '../src/types.js';

let report: Report;

beforeAll(async () => {
  const fx = await loadFixture(join(import.meta.dirname, '..', 'fixtures', 'acme-outdoors'), { scenario: 'initial' });
  report = await runMigrationCheck(fx.inventory, {
    base: fx.manifest.origin,
    transport: createFixtureTransport(fx.site),
    target: 'fixture acme-outdoors (initial)',
  });
});

describe('reports', () => {
  it('describes every issue code once', () => {
    expect(new Set(ISSUE_TYPES.map((i) => i.code)).size).toBe(ISSUE_TYPES.length);
  });

  it('groups by failure type, errors first', () => {
    const groups = groupByIssue(report);
    expect(groups[0]!.info.code).toBe('redirect-loop');
    expect(groups.map((g) => g.info.severity).lastIndexOf('error')).toBeLessThan(
      groups.map((g) => g.info.severity).indexOf('warning'),
    );
  });

  it('text report shows old URL, expected target and actual outcome', () => {
    const text = formatReport(report, 'text');
    expect(text).toContain('✖ 6 failing');
    expect(text).toContain('/shop/packs/summit-30.html');
    expect(text).toContain('expected  /gear/packs/summit-30');
    expect(text).toContain('actual    301 → /gear/pack/summit-30 (404)');
    expect(text).toContain('/deals → /offers/winter → /deals');
    expect(text).not.toContain('\x1b[');
    expect(formatReport(report, 'text', true)).toContain('\x1b[31m');
  });

  it('markdown report has one table per failure type', () => {
    const md = formatReport(report, 'markdown');
    expect(md).toContain('### ❌ Redirect loop (1)');
    expect(md).toContain('| `/sale.html` | `/offers` | 301 → /deals, 301 → /offers/winter, 302 → /deals ↺ loop |');
    expect(md).toContain('<details><summary>✅');
  });

  it('json report round-trips', () => {
    const parsed = JSON.parse(formatReport(report, 'json')) as Report;
    expect(parsed.summary).toEqual(report.summary);
    expect(parsed.tool).toBe('seo-migration-lab');
  });

  it('html report is self-contained and escapes content', () => {
    const page = formatReport(report, 'html');
    expect(page).toMatch(/^<!doctype html>/);
    expect(page).not.toMatch(/<script|<link /);
    expect(page).toContain('Redirect loop');
    expect(page).toContain('&lt;link rel=&quot;canonical&quot;&gt;');
  });
});
