# SEO Migration Lab

[![CI](https://github.com/afshinhaghighat/seo-migration-lab/actions/workflows/ci.yml/badge.svg)](https://github.com/afshinhaghighat/seo-migration-lab/actions/workflows/ci.yml)
[![Pages](https://github.com/afshinhaghighat/seo-migration-lab/actions/workflows/pages.yml/badge.svg)](https://afshinhaghighat.github.io/seo-migration-lab/)
[![License](https://img.shields.io/github/license/afshinhaghighat/seo-migration-lab)](LICENSE)
![TypeScript](https://img.shields.io/badge/types-TypeScript-3178c6)

**Rehearse a site relaunch without losing important entry paths.**

SEO Migration Lab takes your list of old URLs, follows each one through your redirect rules hop by hop, and reports
what breaks, grouped by failure type: redirect chains, redirect loops, broken redirects, missing redirects, wrong
destinations, canonical mismatches, leftover `noindex` tags and broken links on the new pages. Run it against an
in-memory fixture before anything is deployed, or against staging and production over HTTP.

**[Live demo and lab →](https://afshinhaghighat.github.io/seo-migration-lab/)** ·
**[Case study →](https://afshinhaghighat.github.io/seo-migration-lab/case-study/)** ·
[Reference](docs/reference.md)

![The SEO Migration Lab demo](docs/images/hero-v2.png)

## Why

A relaunch changes thousands of URLs, and search engines, bookmarks and backlinks still point at the old ones. The
common mistakes are boring and expensive: a typo in a redirect target, a forgotten rule, a chain of three redirects
left over from the last relaunch, a `302` where a `301` was meant, two rules that send each other round in circles,
or a new page that redirects correctly but still carries the old canonical URL or a staging `noindex`. Most of these
return a healthy-looking status code, so nobody notices until traffic drops.

SEO Migration Lab turns "we think the redirects are fine" into a repeatable check with evidence for every URL.

## How it works

1. **Inventory.** A CSV of old URLs, the destination each one should reach, and an optional label and priority.
2. **Trace.** Each old URL is requested with redirects handled manually. Every hop (URL, status, `Location`) is
   recorded. The trace stops at the first URL it has already seen, so a loop is reported with the URLs in the cycle
   instead of being followed forever, and the run carries on with the next URL. A hop limit catches endless chains of
   unique URLs.
3. **Inspect.** The final page's HTML is parsed (Cheerio) for its canonical link, robots directives and links.
   `X-Robots-Tag` headers are checked too.
4. **Classify.** Each URL gets `pass`, `warn` or `fail` plus a list of issues with a fix hint.
5. **Report.** All traces are merged into a graph of observed requests and printed as text, JSON, Markdown or a
   self-contained HTML page. The exit code tells CI whether to block the launch.

The lab in the demo runs this same engine in your browser against a seeded outdoor-gear shop.

![Routes in the lab, grouped by failure type](docs/images/lab-v2.png)

## Install

Requires Node.js 20 or newer.

```bash
npm install --save-dev @afshinhaghighat/seo-migration-lab
# or run it once
npx @afshinhaghighat/seo-migration-lab --help
```

To work from source:

```bash
git clone https://github.com/afshinhaghighat/seo-migration-lab.git
cd seo-migration-lab
npm ci
npm run build
npm run lab -- --help      # same as: node dist/cli.js --help
```

## Quickstart: a worked example

The repository ships a seeded fixture, [`fixtures/acme-outdoors`](fixtures/acme-outdoors): an old site tree, the new
site, a 16-row `migration.csv` and two redirect maps. `initial` is the launch-day draft with realistic bugs;
`repaired` is the same relaunch after fixing them.

```bash
npm run lab -- check --fixture fixtures/acme-outdoors --scenario initial
```

Expected output (abridged), exit code `1`:

```text
SEO Migration Lab · 16 old URLs checked
Target: fixture acme-outdoors (initial)

✖ 6 failing   ▲ 3 warning   ✔ 7 passing

Redirect loop (1)  redirect-loop
  /sale.html  · Winter sale
    expected  /offers
    actual    301 → /deals, 301 → /offers/winter, 302 → /deals ↺ loop
    why       Redirect loop between 2 URLs.
  → Remove or retarget one rule in the cycle so the chain ends on a 200 page.

Broken redirect (1)  broken-redirect
  /shop/packs/summit-30.html  · Summit 30 pack
    expected  /gear/packs/summit-30
    actual    301 → /gear/pack/summit-30 (404)
    why       Redirect leads to 404 at /gear/pack/summit-30.
  → The rule points at a page that does not exist. Fix the target path or publish the page.

Missing redirect (1)  missing-redirect
  /size-guide.html  · Size guide
    expected  /help/size-guide
    actual    404
  ...

Cycles
  /deals → /offers/winter → /deals

Migration check failed: 6 of 16 URLs lose their entry path.
```

Every entry shows the **old URL**, the **expected target** and the **actual outcome**. Now the repaired map, with
link checking on, exit code `0`:

```bash
npm run lab -- check --fixture fixtures/acme-outdoors --scenario repaired --check-links
```

```text
SEO Migration Lab · 16 old URLs checked
Target: fixture acme-outdoors (repaired)

✖ 0 failing   ▲ 0 warning   ✔ 16 passing

Migration check passed. Every old URL reaches its canonical destination.
```

## Usage

### Check a live site

```bash
seo-migration-lab check \
  --inventory migration.csv \
  --base https://staging.example.com \
  --alias https://www.example.com \
  --check-links \
  --format html --out migration-report.html
```

`--alias` tells the checker that links, redirects and canonicals pointing at the production domain should be read as
the base, which is what you want when rehearsing on staging. Add `--header "Authorization: Basic …"` for a protected
staging site.

### Inventory format

```csv
old,expected,label,priority
/shop/tents/alpine-2p.html,/gear/tents/alpine-2p,Alpine 2P tent,high
/shop/tents/alpine-3p.html,gone,Discontinued,low
/blog/2019/packing-list/,/journal/packing-list,Blog post,
/about,,,
```

- `old` (required) and `expected` can be paths or absolute URLs. Aliases: `old_url`, `from`, `url`; `expected_url`,
  `to`, `target`, `new`.
- `expected: gone` (or `410`, `404`) means the URL is retired on purpose and should answer 410 or 404.
- An empty `expected` passes any final `200` whose canonical points at itself.
- JSON arrays and plain text (one URL per line) work too.
- `seo-migration-lab inventory ./old-site` writes a starter CSV from a folder of old HTML files.

### Commands and options

| Command | What it does |
| --- | --- |
| `check` | Check old URLs against a fixture (`--fixture`) or a live origin (`--base`). |
| `serve --fixture <dir>` | Serve a fixture and its redirect rules over HTTP (default port 4321). |
| `inventory <dir>` | List the pages of an old static site as CSV. |

| `check` option | Default | Meaning |
| --- | --- | --- |
| `-i, --inventory <file>` | fixture's `migration.csv` | Old URLs to check (CSV, JSON or text). |
| `-b, --base <url>` | fixture origin | Origin to test over HTTP. |
| `-f, --fixture <dir>` | | Fixture to rehearse in memory. With `--base`, only its inventory and origin alias are used. |
| `-s, --scenario <name>` | first scenario | Fixture scenario. |
| `-r, --redirects <file>` | scenario's `_redirects` | Override the fixture's rules. |
| `-a, --alias <origin>` | | Extra origin treated as the base. Repeatable. |
| `--max-hops <n>` | `10` | Requests per URL before giving up. |
| `--max-redirects <n>` | `1` | Redirects allowed before reporting a chain. |
| `--trailing-slash <mode>` | `ignore` | `ignore` treats `/a` and `/a/` as equal; `strict` doesn't. |
| `--check-links` | off | Also request internal links on destination pages. |
| `--follow-external` | off | Request redirect targets on other origins instead of stopping at them. |
| `--header <k:v>` | | Extra request header for live checks. Repeatable. |
| `--concurrency <n>` | `4` | Parallel checks. |
| `--format <fmt>` | `text` | `text`, `json`, `markdown` or `html`. |
| `-o, --out <file>` | stdout | Write the report to a file. |
| `--strict` | off | Exit `1` on warnings too. |

### Exit codes

| Code | Meaning |
| --- | --- |
| `0` | Every old URL reaches its destination (warnings allowed unless `--strict`). |
| `1` | At least one URL failed, or warned with `--strict`. |
| `2` | Usage or input error: unknown flag, unreadable inventory, invalid redirect rules, missing fixture. |

### In CI

```yaml
- run: npx @afshinhaghighat/seo-migration-lab check -i migration.csv --base ${{ vars.STAGING_URL }} --alias https://www.example.com --format markdown --out report.md
- if: always()
  run: cat report.md >> "$GITHUB_STEP_SUMMARY"
```

## Library API

```ts
import { readFile } from 'node:fs/promises';
import {
  runMigrationCheck,
  parseInventory,
  createFetchTransport,
  formatMarkdownReport,
} from '@afshinhaghighat/seo-migration-lab';

const report = await runMigrationCheck(parseInventory(await readFile('migration.csv', 'utf8')), {
  base: 'https://staging.example.com',
  aliases: ['https://www.example.com'],
  transport: createFetchTransport({ headers: { authorization: 'Basic …' } }),
  checkLinks: true,
  onResult: (result, done, total) => console.error(`${done}/${total} ${result.status} ${result.entry.old}`),
});

console.log(formatMarkdownReport(report));
process.exitCode = report.summary.fail > 0 ? 1 : 0;
```

| Export | Purpose |
| --- | --- |
| `runMigrationCheck(entries, options)` | Check every entry and return a `Report` (`summary`, `results`, `links`, `graph`). |
| `traceUrl(url, transport, ctx)` / `classify(...)` | The two halves of a single check, for custom pipelines. |
| `createFetchTransport(options)` | `fetch` with `redirect: 'manual'`, headers and a timeout. |
| `createFixtureTransport(site)` | Answer from an in-memory site (pages + rules). Works in the browser. |
| `parseRedirects` / `loadRules` / `findRule` | `_redirects` parser and matcher (`:placeholders`, `*` splats). |
| `parseInventory` / `formatInventoryCsv` | Read and write inventories. |
| `inspectHtml(html)` | Canonical, robots, title and links of a page. |
| `formatTextReport` / `formatMarkdownReport` / `formatJsonReport` / `formatHtmlReport` | Reports. |
| `ISSUE_TYPES` | Every issue code with severity, title and fix hint. |

Node-only helpers live in `@afshinhaghighat/seo-migration-lab/node`: `loadFixture(dir, { scenario })`,
`serveFixture(site, { port })`, `inventoryFromTree(dir)`.

Every result carries the full trace, so you can build your own views:

```ts
interface UrlResult {
  entry: MigrationEntry;     // { old, expected?, label?, priority? }
  url: string;               // absolute old URL
  expected?: string;         // absolute expected URL or 'gone'
  hops: Hop[];               // { url, status, kind: 'redirect' | 'final' | 'error' | 'external', location? }
  finalUrl?: string;
  finalStatus?: number;
  redirects: number;
  page?: PageFacts;          // { canonical, robots, title, links }
  cycle?: string[];          // URLs in the loop, in visiting order
  issues: Issue[];           // { code, severity, message, urls? }
  status: 'pass' | 'warn' | 'fail';
}
```

![The request graph, with the loop highlighted](docs/images/graph-v2.png)

## What it checks

| Code | Severity | Meaning |
| --- | --- | --- |
| `redirect-loop` | error | The trace revisits a URL. The cycle members are listed. |
| `too-many-hops` | error | More than `--max-hops` requests without a final answer. |
| `broken-redirect` | error | A redirect ends on a 4xx or 5xx page. |
| `missing-redirect` | error | The old URL itself answers 4xx/5xx. |
| `wrong-target` | error | The final URL isn't the expected destination. |
| `canonical-mismatch` | error | The destination's canonical points somewhere else (warning when no target was given). |
| `noindex` | error | The destination carries `noindex` in a robots meta tag or `X-Robots-Tag`. |
| `unexpected-status` | error | A `gone` URL still answers 200, or the final status is unusual. |
| `network-error` | error | DNS, TLS, timeout or connection failure. |
| `redirect-chain` | warning | More redirects than `--max-redirects`. |
| `temporary-redirect` | warning | A 302, 303 or 307 where a permanent move is meant. |
| `missing-canonical` | warning | The destination has no canonical link. |
| `broken-link` | warning | With `--check-links`: the destination links to internal URLs that fail. |

## Fixtures

A fixture is a folder that describes a site as files, so a migration can be rehearsed before anything is deployed:

```text
fixtures/acme-outdoors/
├── fixture.json            { name, origin, description, scenarios }
├── migration.csv           the inventory
├── old-site/               the site before the relaunch (for `inventory`)
├── site/                   the new site as static HTML
└── scenarios/
    ├── initial/_redirects
    └── repaired/
        ├── _redirects
        └── site/…          files that replace or add to site/ in this scenario
```

See [docs/reference.md](docs/reference.md#fixtures) for the full format and the host behaviour it simulates.
`node scripts/seed-fixture.mjs` regenerates the Acme fixture.

## Demo, case study and acceptance checks

- **[Lab](https://afshinhaghighat.github.io/seo-migration-lab/#lab):** edit the redirect map, switch scenarios, filter
  results by failure type, view the request graph and download reports.
- **[Case study](https://afshinhaghighat.github.io/seo-migration-lab/case-study/):** constraints, changes and
  before/after evidence for the Acme relaunch (also in [docs/case-study.md](docs/case-study.md)).

Reproduce the acceptance checks from a clean checkout:

```bash
npm ci && npm run build
npm run lab -- check -f fixtures/acme-outdoors -s initial    # exit 1; reports the broken /shop/packs/summit-30.html redirect and the /deals ↔ /offers/winter loop
npm run lab -- check -f fixtures/acme-outdoors -s repaired   # exit 0; /shop/packs/summit-30.html lands on /gear/packs/summit-30 with a self canonical
npm test                                                     # unit tests, including test/fixture.test.ts for both acceptance criteria
npm run smoke                                                # runs the built CLI binary
```

## Known limitations

- The fixture host evaluates redirect rules before files (as if every rule were forced) and does not match on query
  strings, headers, countries or languages.
- Canonicals and robots tags are read from the HTML response; anything injected by client-side JavaScript isn't seen.
- Redirects to other origins are recorded but not requested unless you pass `--follow-external`.
- Meta-refresh and JavaScript redirects are not followed.
- `HEAD` is never used: every hop is a `GET`, which is closer to what crawlers do but costs more bandwidth on large
  inventories. Tune `--concurrency` for production checks.

## Development

```bash
npm ci
npm test               # vitest
npm run typecheck
npm run build          # tsup → dist/
npm run smoke          # built CLI end to end
npm run demo:dev       # Astro demo on http://localhost:4321/seo-migration-lab/
npm run demo:build && npm run e2e   # Playwright tests against the built demo
node scripts/screenshots.mjs        # regenerate README images (bump the -vN suffix)
```

## Changelog and versions

Every merged change is logged in [CHANGELOG.md](CHANGELOG.md), and each version is tagged with a [GitHub release](https://github.com/afshinhaghighat/seo-migration-lab/releases). Fixes are patch releases and new features are minor releases; while the version is 0.x, a breaking change is a minor release marked **Breaking:** in the changelog. Each pull request adds a changeset (`npx changeset`); see [RELEASING.md](RELEASING.md).

## License

[MIT](LICENSE) © [Afshin Haghighatnia](https://afshin.dev)
