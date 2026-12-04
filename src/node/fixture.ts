import { existsSync } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { inspectHtml } from '../html.js';
import { parseInventory } from '../inventory.js';
import { loadRules, type RedirectRule } from '../redirects.js';
import type { FixtureSite } from '../transport.js';
import type { MigrationEntry } from '../types.js';

/** Metadata stored in a fixture's `fixture.json`. */
export interface FixtureManifest {
  name: string;
  origin: string;
  description?: string;
  /** Scenario name → one-line description. */
  scenarios?: Record<string, string>;
}

export interface LoadedFixture {
  dir: string;
  manifest: FixtureManifest;
  scenario?: string;
  site: FixtureSite;
  /** Entries from `migration.csv` (empty when the fixture has none). */
  inventory: MigrationEntry[];
}

export class FixtureError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FixtureError';
  }
}

/** Read every file under `dir` into a map keyed by POSIX relative path. */
export async function readTree(dir: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  if (!existsSync(dir)) return out;
  const walk = async (current: string) => {
    for (const entry of await readdir(current, { withFileTypes: true })) {
      const full = join(current, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (entry.isFile()) out[relative(dir, full).split(sep).join('/')] = await readFile(full, 'utf8');
    }
  };
  await walk(dir);
  return out;
}

/**
 * Load a fixture directory:
 *
 * ```
 * fixture.json        { name, origin, scenarios }
 * migration.csv       old,expected,label,priority
 * site/               the new site as static HTML
 * _redirects          default rules (optional when scenarios exist)
 * scenarios/<name>/   _redirects + optional site/ overlay per scenario
 * ```
 */
export async function loadFixture(
  dir: string,
  options: { scenario?: string; redirects?: string } = {},
): Promise<LoadedFixture> {
  const manifestPath = join(dir, 'fixture.json');
  if (!existsSync(manifestPath)) throw new FixtureError(`${dir} is not a fixture: fixture.json is missing.`);
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as FixtureManifest;
  if (!manifest.origin) throw new FixtureError('fixture.json needs an "origin".');

  const scenarios = Object.keys(manifest.scenarios ?? {});
  const scenario = options.scenario ?? (existsSync(join(dir, '_redirects')) ? undefined : scenarios[0]);
  if (scenario && !existsSync(join(dir, 'scenarios', scenario))) {
    throw new FixtureError(`Unknown scenario "${scenario}". Available: ${scenarios.join(', ') || 'none'}.`);
  }

  const pages = await readTree(join(dir, 'site'));
  if (scenario) Object.assign(pages, await readTree(join(dir, 'scenarios', scenario, 'site')));

  const redirectsPath =
    options.redirects ??
    [scenario && join(dir, 'scenarios', scenario, '_redirects'), join(dir, '_redirects')].find(
      (p): p is string => Boolean(p && existsSync(p)),
    );
  let redirects: RedirectRule[] = [];
  if (redirectsPath) redirects = loadRules(await readFile(redirectsPath, 'utf8'));

  const csv = join(dir, 'migration.csv');
  const inventory = existsSync(csv) ? parseInventory(await readFile(csv, 'utf8')) : [];

  return { dir, manifest, scenario, site: { origin: manifest.origin, pages, redirects }, inventory };
}

/**
 * Derive an inventory from a folder of old HTML files (`about.html` → `/about.html`,
 * `blog/post/index.html` → `/blog/post/`). Titles become labels.
 */
export async function inventoryFromTree(dir: string): Promise<MigrationEntry[]> {
  if (!existsSync(dir) || !(await stat(dir)).isDirectory()) throw new FixtureError(`${dir} is not a directory.`);
  const files = await readTree(dir);
  return Object.keys(files)
    .filter((f) => f.endsWith('.html') && f !== '404.html')
    .map((f) => {
      const path = f === 'index.html' ? '/' : f.endsWith('/index.html') ? `/${f.slice(0, -'index.html'.length)}` : `/${f}`;
      return { old: path, label: inspectHtml(files[f]!).title };
    })
    .sort((a, b) => a.old.localeCompare(b.old));
}
