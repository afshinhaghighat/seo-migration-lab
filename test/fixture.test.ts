import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runMigrationCheck } from '../src/check.js';
import { FixtureError, inventoryFromTree, loadFixture } from '../src/node/fixture.js';
import { createFixtureTransport, resolveFixtureRequest } from '../src/transport.js';

const dir = join(import.meta.dirname, '..', 'fixtures', 'acme-outdoors');
const ORIGIN = 'https://www.acme-outdoors.com';

async function check(scenario: 'initial' | 'repaired') {
  const fx = await loadFixture(dir, { scenario });
  return runMigrationCheck(fx.inventory, {
    base: fx.manifest.origin,
    transport: createFixtureTransport(fx.site),
    checkLinks: true,
  });
}

describe('acme-outdoors fixture', () => {
  it('loads the manifest, inventory, site and scenario overlay', async () => {
    const fx = await loadFixture(dir, { scenario: 'repaired' });
    expect(fx.manifest.name).toBe('acme-outdoors');
    expect(fx.inventory).toHaveLength(16);
    expect(fx.site.pages['journal/trail-mix/index.html']).toContain(`${ORIGIN}/journal/trail-mix"`);
    expect(fx.site.redirects.length).toBeGreaterThan(10);
  });

  it('defaults to the first scenario and rejects unknown ones', async () => {
    expect((await loadFixture(dir)).scenario).toBe('initial');
    await expect(loadFixture(dir, { scenario: 'nope' })).rejects.toThrowError(FixtureError);
    await expect(loadFixture(join(dir, 'site'))).rejects.toThrowError(/fixture.json/);
  });

  it('answers like a static host: rules first, then files, then 404.html', async () => {
    const { site } = await loadFixture(dir, { scenario: 'initial' });
    expect(resolveFixtureRequest(site, `${ORIGIN}/shop/tents/?ref=nav`)).toMatchObject({
      status: 301,
      headers: { location: '/gear/tents?ref=nav' },
    });
    expect(resolveFixtureRequest(site, `${ORIGIN}/gear/tents/`).status).toBe(200);
    expect(resolveFixtureRequest(site, `${ORIGIN}/shop/tents/alpine-3p.html`).status).toBe(410);
    expect(resolveFixtureRequest(site, `${ORIGIN}/missing`)).toMatchObject({ status: 404 });
    expect(() => resolveFixtureRequest(site, 'https://other.test/')).toThrowError(/No fixture/);
  });

  // Acceptance: the fixture report identifies a broken redirect and verifies the repaired canonical destination.
  it('initial report finds the broken redirect; repaired report verifies its canonical destination', async () => {
    const initial = await check('initial');
    const summit = initial.results.find((r) => r.entry.old === '/shop/packs/summit-30.html')!;
    expect(summit.status).toBe('fail');
    expect(summit.issues[0]).toMatchObject({ code: 'broken-redirect', urls: [`${ORIGIN}/gear/pack/summit-30`] });
    expect(summit.finalStatus).toBe(404);

    const repaired = await check('repaired');
    const fixed = repaired.results.find((r) => r.entry.old === '/shop/packs/summit-30.html')!;
    expect(fixed).toMatchObject({ status: 'pass', finalUrl: `${ORIGIN}/gear/packs/summit-30`, finalStatus: 200, redirects: 1 });
    expect(fixed.page?.canonical).toBe(`${ORIGIN}/gear/packs/summit-30`);
  });

  // Acceptance: a redirect loop fails the check and identifies the URLs in the cycle.
  it('initial report fails the loop and names the URLs in the cycle', async () => {
    const initial = await check('initial');
    const sale = initial.results.find((r) => r.entry.old === '/sale.html')!;
    expect(sale.status).toBe('fail');
    expect(sale.issues[0]!.code).toBe('redirect-loop');
    expect(sale.cycle).toEqual([`${ORIGIN}/deals`, `${ORIGIN}/offers/winter`]);
    expect(initial.graph.cycles).toEqual([[`${ORIGIN}/deals`, `${ORIGIN}/offers/winter`]]);
  });

  it('initial has every seeded bug; repaired is clean', async () => {
    const initial = await check('initial');
    expect(initial.summary).toMatchObject({ total: 16, fail: 6, warn: 4, pass: 6 });
    expect(Object.keys(initial.summary.byCode).sort()).toEqual([
      'broken-link',
      'broken-redirect',
      'canonical-mismatch',
      'missing-canonical',
      'missing-redirect',
      'noindex',
      'redirect-chain',
      'redirect-loop',
      'temporary-redirect',
      'wrong-target',
    ]);
    const repaired = await check('repaired');
    expect(repaired.summary).toMatchObject({ total: 16, fail: 0, warn: 0, pass: 16 });
  });

  it('derives an inventory from the old site tree', async () => {
    const entries = await inventoryFromTree(join(dir, 'old-site'));
    expect(entries).toHaveLength(16);
    expect(entries[0]).toEqual({ old: '/', label: 'Acme Outdoors Shop | Acme Outdoors Shop' });
    expect(entries.map((e) => e.old)).toContain('/blog/2019/packing-list/');
  });
});
