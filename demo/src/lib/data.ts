// Build-time data: the real engine runs against the seeded fixture while Astro renders the pages.
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  createFixtureTransport,
  formatInventoryCsv,
  formatTextReport,
  runMigrationCheck,
  type Report,
} from '../../../src/index';
import { loadFixture, readTree, type LoadedFixture } from '../../../src/node/index';

// Bundling moves this module, so find the fixture by walking up from the working directory.
function findFixture(start: string): string {
  for (let dir = start; ; dir = dirname(dir)) {
    const candidate = join(dir, 'fixtures', 'acme-outdoors');
    if (existsSync(join(candidate, 'fixture.json'))) return candidate;
    if (dirname(dir) === dir) throw new Error('fixtures/acme-outdoors not found');
  }
}
export const FIXTURE_DIR = findFixture(process.cwd());

export interface ScenarioData {
  name: 'initial' | 'repaired';
  description: string;
  redirects: string;
  overlay: Record<string, string>;
  report: Report;
  text: string;
}

async function scenario(name: 'initial' | 'repaired'): Promise<{ fx: LoadedFixture; data: ScenarioData }> {
  const fx = await loadFixture(FIXTURE_DIR, { scenario: name });
  const report = await runMigrationCheck(fx.inventory, {
    base: fx.manifest.origin,
    transport: createFixtureTransport(fx.site),
    checkLinks: true,
    target: `fixture acme-outdoors (${name})`,
  });
  report.generatedAt = '2026-12-04T09:00:00.000Z';
  return {
    fx,
    data: {
      name,
      description: fx.manifest.scenarios?.[name] ?? '',
      redirects: await readFile(`${FIXTURE_DIR}/scenarios/${name}/_redirects`, 'utf8'),
      overlay: await readTree(`${FIXTURE_DIR}/scenarios/${name}/site`),
      report,
      text: formatTextReport(report),
    },
  };
}

const initial = await scenario('initial');
const repaired = await scenario('repaired');

export const manifest = initial.fx.manifest;
export const basePages = await readTree(`${FIXTURE_DIR}/site`);
export const inventoryCsv = formatInventoryCsv(initial.fx.inventory);
export const scenarios = { initial: initial.data, repaired: repaired.data };
export const oldSiteCount = Object.keys(await readTree(`${FIXTURE_DIR}/old-site`)).length;
