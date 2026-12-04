#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { exitCodeFor, runMigrationCheck } from './check.js';
import { formatInventoryCsv, parseInventory } from './inventory.js';
import { inventoryFromTree, loadFixture } from './node/fixture.js';
import { serveFixture } from './node/server.js';
import { formatReport, type ReportFormat } from './report/index.js';
import { createFetchTransport, createFixtureTransport } from './transport.js';
import type { Transport } from './types.js';
import { VERSION } from './version.js';

export const EXIT = { OK: 0, FAILED: 1, USAGE: 2 } as const;

const HELP = `seo-migration-lab ${VERSION}
Rehearse a site relaunch: follow every old URL and report what breaks.

Usage
  seo-migration-lab check   [options]       Check old URLs against a live site or a fixture
  seo-migration-lab serve   --fixture <dir> Serve a fixture over HTTP with its redirect rules
  seo-migration-lab inventory <old-site-dir> List the URLs of an old static site as CSV

check options
  -i, --inventory <file>    CSV (old,expected,label,priority), JSON or one URL per line.
                            Defaults to the fixture's migration.csv.
  -b, --base <url>          Origin to test against over HTTP (staging or production).
  -f, --fixture <dir>       Test an in-memory fixture. With --base, only take the fixture's
                            inventory and origin alias and check the live server.
  -s, --scenario <name>     Fixture scenario (e.g. initial, repaired).
  -r, --redirects <file>    Use this _redirects (or JSON) file with the fixture.
  -a, --alias <origin>      Treat this origin as the base (repeatable), e.g. the old production domain.
      --max-hops <n>        Requests per URL before giving up (default 10).
      --max-redirects <n>   Redirects allowed before reporting a chain (default 1).
      --trailing-slash <m>  ignore (default) or strict.
      --check-links         Also check internal links on destination pages.
      --follow-external     Request redirect targets on other origins.
      --header <k:v>        Extra request header for live checks (repeatable).
      --concurrency <n>     Parallel checks (default 4).
      --format <fmt>        text (default), json, markdown or html.
  -o, --out <file>          Write the report to a file instead of stdout.
      --strict              Exit 1 on warnings too.
      --no-color            Disable colours in text output.

serve options
  -f, --fixture <dir>  -s, --scenario <name>  -r, --redirects <file>  -p, --port <n> (default 4321)

Exit codes
  0  every old URL reaches its destination (warnings allowed unless --strict)
  1  at least one URL failed (or warned, with --strict)
  2  usage or input error
`;

type Io = { stdout: (s: string) => void; stderr: (s: string) => void; isTTY?: boolean };

const defaultIo: Io = {
  stdout: (s) => process.stdout.write(s),
  stderr: (s) => process.stderr.write(s),
  isTTY: process.stdout.isTTY,
};

class UsageError extends Error {}

function int(value: string | undefined, name: string, fallback: number): number {
  if (value === undefined) return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) throw new UsageError(`--${name} must be a non-negative integer.`);
  return n;
}

async function check(args: string[], io: Io): Promise<number> {
  const { values } = parseArgs({
    args,
    options: {
      inventory: { type: 'string', short: 'i' },
      base: { type: 'string', short: 'b' },
      fixture: { type: 'string', short: 'f' },
      scenario: { type: 'string', short: 's' },
      redirects: { type: 'string', short: 'r' },
      alias: { type: 'string', short: 'a', multiple: true },
      'max-hops': { type: 'string' },
      'max-redirects': { type: 'string' },
      'trailing-slash': { type: 'string' },
      'check-links': { type: 'boolean' },
      'follow-external': { type: 'boolean' },
      header: { type: 'string', multiple: true },
      concurrency: { type: 'string' },
      format: { type: 'string' },
      out: { type: 'string', short: 'o' },
      strict: { type: 'boolean' },
      'no-color': { type: 'boolean' },
    },
  });

  const format = (values.format ?? 'text') as ReportFormat;
  if (!['text', 'json', 'markdown', 'html'].includes(format)) throw new UsageError(`Unknown --format "${values.format}".`);
  const trailingSlash = (values['trailing-slash'] ?? 'ignore') as 'ignore' | 'strict';
  if (!['ignore', 'strict'].includes(trailingSlash)) throw new UsageError('--trailing-slash must be ignore or strict.');

  let transport: Transport;
  let base: string;
  let target: string;
  let inventory = values.inventory ? parseInventory(await readFile(values.inventory, 'utf8')) : undefined;
  const aliases = values.alias ?? [];

  const headers: Record<string, string> = {};
  for (const hv of values.header ?? []) {
    const i = hv.indexOf(':');
    if (i < 1) throw new UsageError(`--header must look like "name: value" (got "${hv}").`);
    headers[hv.slice(0, i).trim()] = hv.slice(i + 1).trim();
  }

  if (values.fixture && !values.base) {
    // Rehearsal: answer every request from the in-memory fixture.
    const fx = await loadFixture(values.fixture, { scenario: values.scenario, redirects: values.redirects });
    transport = createFixtureTransport(fx.site);
    base = fx.manifest.origin;
    target = `fixture ${fx.manifest.name}${fx.scenario ? ` (${fx.scenario})` : ''}`;
    inventory ??= fx.inventory;
  } else {
    if (!values.base) throw new UsageError('Pass --base <url> for a live check or --fixture <dir> for a rehearsal.');
    if (values.fixture) {
      // Live check of a served fixture: take its inventory, treat its production origin as an alias.
      const fx = await loadFixture(values.fixture, { scenario: values.scenario, redirects: values.redirects });
      inventory ??= fx.inventory;
      aliases.push(fx.manifest.origin);
    }
    transport = createFetchTransport({ headers });
    base = values.base;
    target = values.base;
  }
  try {
    new URL(base);
  } catch {
    throw new UsageError(`--base must be an absolute URL (got "${base}").`);
  }
  if (!inventory?.length) throw new UsageError('No inventory: pass --inventory <file>.');

  const report = await runMigrationCheck(inventory, {
    base,
    target,
    transport,
    aliases,
    maxHops: int(values['max-hops'], 'max-hops', 10),
    maxRedirects: int(values['max-redirects'], 'max-redirects', 1),
    trailingSlash,
    checkLinks: values['check-links'],
    followExternal: values['follow-external'],
    concurrency: int(values.concurrency, 'concurrency', 4),
  });

  const color = format === 'text' && !values.out && !values['no-color'] && Boolean(io.isTTY) && !process.env.NO_COLOR;
  const output = formatReport(report, format, color);
  if (values.out) {
    await writeFile(values.out, output);
    io.stderr(
      `Wrote ${format} report to ${values.out}: ${report.summary.fail} failing, ${report.summary.warn} warning, ${report.summary.pass} passing.\n`,
    );
  } else {
    io.stdout(output);
  }
  return exitCodeFor(report, values.strict);
}

async function serve(args: string[], io: Io): Promise<number> {
  const { values } = parseArgs({
    args,
    options: {
      fixture: { type: 'string', short: 'f' },
      scenario: { type: 'string', short: 's' },
      redirects: { type: 'string', short: 'r' },
      port: { type: 'string', short: 'p' },
      host: { type: 'string' },
    },
  });
  if (!values.fixture) throw new UsageError('serve needs --fixture <dir>.');
  const fx = await loadFixture(values.fixture, { scenario: values.scenario, redirects: values.redirects });
  const running = await serveFixture(fx.site, { port: int(values.port, 'port', 4321), host: values.host });
  io.stdout(
    `Serving ${fx.manifest.name}${fx.scenario ? ` (${fx.scenario})` : ''} at ${running.url}\n` +
      `${fx.site.redirects.length} redirect rules, ${Object.keys(fx.site.pages).length} files.\n` +
      `Check it with: seo-migration-lab check --fixture ${values.fixture} --base ${running.url}\n`,
  );
  await new Promise<void>((resolve) => {
    process.once('SIGINT', resolve);
    process.once('SIGTERM', resolve);
  });
  await running.close();
  return EXIT.OK;
}

async function inventory(args: string[], io: Io): Promise<number> {
  const { positionals } = parseArgs({ args, allowPositionals: true, options: {} });
  if (!positionals[0]) throw new UsageError('inventory needs a directory of old HTML files.');
  io.stdout(formatInventoryCsv(await inventoryFromTree(positionals[0])));
  return EXIT.OK;
}

/** Run the CLI and return the exit code (exported for tests). */
export async function main(argv: string[], io: Io = defaultIo): Promise<number> {
  const [command, ...rest] = argv;
  try {
    if (!command || command === '--help' || command === '-h' || command === 'help') {
      io.stdout(HELP);
      return command ? EXIT.OK : EXIT.USAGE;
    }
    if (command === '--version' || command === '-v') {
      io.stdout(`${VERSION}\n`);
      return EXIT.OK;
    }
    if (rest.includes('--help') || rest.includes('-h')) {
      io.stdout(HELP);
      return EXIT.OK;
    }
    if (command === 'check') return await check(rest, io);
    if (command === 'serve') return await serve(rest, io);
    if (command === 'inventory') return await inventory(rest, io);
    throw new UsageError(`Unknown command "${command}".`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    io.stderr(`seo-migration-lab: ${message}\n`);
    if (!(err instanceof UsageError)) io.stderr('Run with --help for usage.\n');
    return EXIT.USAGE;
  }
}

function invokedDirectly(): boolean {
  try {
    return Boolean(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(process.argv[1]!)).href;
  } catch {
    return false;
  }
}
if (invokedDirectly()) {
  main(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
