import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { main } from '../src/cli.js';
import { runMigrationCheck } from '../src/check.js';
import { loadFixture } from '../src/node/fixture.js';
import { serveFixture } from '../src/node/server.js';
import { createFetchTransport } from '../src/transport.js';

const fixture = join(import.meta.dirname, '..', 'fixtures', 'acme-outdoors');

async function cli(...argv: string[]) {
  let stdout = '';
  let stderr = '';
  const code = await main(argv, { stdout: (s) => (stdout += s), stderr: (s) => (stderr += s) });
  return { code, stdout, stderr };
}

describe('cli', () => {
  it('prints help and version', async () => {
    expect((await cli('--help')).stdout).toContain('Exit codes');
    expect((await cli('--version')).stdout.trim()).toMatch(/^\d+\.\d+\.\d+$/);
    expect((await cli()).code).toBe(2);
  });

  it('exits 1 for the initial scenario and 0 for the repaired one', async () => {
    const initial = await cli('check', '--fixture', fixture, '--scenario', 'initial');
    expect(initial.code).toBe(1);
    expect(initial.stdout).toContain('Migration check failed: 6 of 16 URLs');
    const repaired = await cli('check', '-f', fixture, '-s', 'repaired', '--check-links');
    expect(repaired.code).toBe(0);
    expect(repaired.stdout).toContain('Every old URL reaches its canonical destination');
  });

  it('treats warnings as failures with --strict', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'sml-'));
    const inv = join(dir, 'inv.csv');
    await writeFile(inv, 'old,expected\n/contact.html,/company/contact\n');
    expect((await cli('check', '-f', fixture, '-s', 'initial', '-i', inv)).code).toBe(0);
    expect((await cli('check', '-f', fixture, '-s', 'initial', '-i', inv, '--strict')).code).toBe(1);
  });

  it('writes reports in every format', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'sml-'));
    for (const format of ['json', 'markdown', 'html']) {
      const out = join(dir, `report.${format}`);
      const res = await cli('check', '-f', fixture, '-s', 'initial', '--format', format, '-o', out);
      expect(res.code).toBe(1);
      expect(res.stderr).toContain(`Wrote ${format} report`);
      expect((await readFile(out, 'utf8')).length).toBeGreaterThan(500);
    }
  });

  it('accepts a different redirects file for the fixture', async () => {
    const res = await cli('check', '-f', fixture, '-r', join(fixture, 'scenarios', 'repaired', '_redirects'));
    // Redirects are fixed but the initial page bugs (canonical, noindex) remain.
    expect(res.stdout).toContain('Canonical mismatch (1)');
    expect(res.stdout).not.toContain('Redirect loop');
  });

  it('exits 2 on usage errors', async () => {
    expect((await cli('check')).code).toBe(2);
    expect((await cli('check', '-f', fixture, '--format', 'pdf')).code).toBe(2);
    expect((await cli('check', '-f', fixture, '--max-hops', '-1')).code).toBe(2);
    expect((await cli('check', '--base', 'not a url', '-i', join(fixture, 'migration.csv'))).code).toBe(2);
    expect((await cli('check', '-f', '/does/not/exist')).stderr).toContain('fixture.json is missing');
    expect((await cli('frobnicate')).code).toBe(2);
  });

  it('lists an old site as CSV', async () => {
    const res = await cli('inventory', join(fixture, 'old-site'));
    expect(res.stdout.split('\n')[0]).toBe('old,expected,label,priority');
    expect(res.stdout).toContain('/sale.html');
  });
});

describe('serveFixture over real HTTP', () => {
  it('rehearses the migration against a live server with the production origin as alias', async () => {
    const fx = await loadFixture(fixture, { scenario: 'initial' });
    const server = await serveFixture(fx.site);
    try {
      const report = await runMigrationCheck(fx.inventory, {
        base: server.url,
        aliases: [fx.manifest.origin],
        transport: createFetchTransport(),
      });
      expect(report.summary).toMatchObject({ total: 16, fail: 6 });
      const sale = report.results.find((r) => r.entry.old === '/sale.html')!;
      expect(sale.cycle).toEqual([`${server.url}/deals`, `${server.url}/offers/winter`]);

      const res = await cli('check', '-f', fixture, '--base', server.url, '--format', 'json');
      expect(res.code).toBe(1);
      const live = JSON.parse(res.stdout);
      expect(live.summary).toMatchObject({ total: 16, fail: 6, warn: 3, pass: 7 });
      expect(live.options.aliases).toEqual([fx.manifest.origin]);
    } finally {
      await server.close();
    }
  });
});
