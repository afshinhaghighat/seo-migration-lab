# Reference

- [Fixtures](#fixtures)
- [Redirect rules](#redirect-rules)
- [Inventory](#inventory)
- [Supported HTTP checks](#supported-http-checks)
- [How a URL is classified](#how-a-url-is-classified)
- [Exit codes](#exit-codes)
- [Reports](#reports)
- [Migration verification guide](#migration-verification-guide)

## Fixtures

A fixture describes a site as plain files so a migration can be rehearsed in memory, with no server or network.

```text
my-fixture/
├── fixture.json
├── migration.csv          optional; used when --inventory is not given
├── site/                  the new site
├── _redirects             optional default rules
├── old-site/              optional; input for `seo-migration-lab inventory`
└── scenarios/<name>/      optional; one folder per scenario
    ├── _redirects         rules for this scenario
    └── site/              files that replace or add to site/
```

`fixture.json`:

```json
{
  "name": "acme-outdoors",
  "origin": "https://www.acme-outdoors.com",
  "description": "What is moving where.",
  "scenarios": {
    "initial": "Launch-day redirect map.",
    "repaired": "After fixing the report."
  }
}
```

- `origin` is the host the fixture answers for. Requests for any other host fail as `network-error` unless the
  target is external and `--follow-external` is off, in which case the hop is recorded as `external`.
- When `scenarios/` exists and no `--scenario` is given, the first scenario in `fixture.json` is used, unless a root
  `_redirects` exists.
- `--redirects <file>` replaces the rules of whichever scenario is loaded.

### How the fixture host answers

For each request path:

1. The first matching rule wins. `3xx` rules answer with `Location: <target>` (the request query string is appended
   when the target has none). `200` rules serve the target file with a 200 (a rewrite). `404`/`410` rules answer with
   that status and `site/404.html` as the body.
2. Otherwise a file is looked up: `/` → `index.html`; `/a/` → `a/index.html`; `/a` → `a`, `a.html` or
   `a/index.html`.
3. Otherwise `404` with `site/404.html`.

Rules are evaluated before files, as if every rule were forced (`!`). This makes rehearsal results independent of
which old files are still lying around.

### Serving a fixture

```bash
seo-migration-lab serve --fixture fixtures/acme-outdoors --scenario initial --port 4321
seo-migration-lab check --fixture fixtures/acme-outdoors --base http://127.0.0.1:4321
```

The second command takes the fixture's inventory, checks the running server over real HTTP and adds the fixture
origin as an alias, so canonicals written for production still compare correctly. Use the same server for crawlers,
link checkers or Playwright tests.

### Seeding your own fixture

1. Export the old site's URL list (sitemap, analytics, crawler) or run `seo-migration-lab inventory ./old-site`.
2. Fill in `expected` for each row and mark retired URLs as `gone`.
3. Build or export the new site into `site/` (any static site generator output works).
4. Put the planned rules in `scenarios/initial/_redirects`.
5. Iterate on the rules, and copy the final version into a new scenario when you want to keep both for comparison.

## Redirect rules

The `_redirects` format used by Netlify and Cloudflare Pages:

```text
# from                      to                         status
/shop/tents/alpine-2p.html  /gear/tents/alpine-2p      301
/blog/:year/:slug           /journal/:slug             301
/docs/*                     /handbook/:splat           301
/old-promo                  /                          302
/discontinued               /                          410
/app/*                      /index.html                200
```

- One rule per line: `from to [status][!]`. Status defaults to `301`. `#` starts a comment.
- `:name` matches exactly one path segment and can be used in the target.
- A trailing `*` matches the rest of the path, available as `:splat`.
- Trailing slashes are ignored when matching.
- First match wins, so specific rules must sit above catch-alls.
- A JSON array of `{ "from", "to", "status" }` objects is accepted anywhere a rules file is.

## Inventory

CSV with a header row. Recognised columns (case-insensitive):

| Column | Aliases | Notes |
| --- | --- | --- |
| `old` | `old_url`, `from`, `source`, `url` | Required. Path or absolute URL. |
| `expected` | `expected_url`, `to`, `target`, `new`, `new_url` | Path, absolute URL, or `gone` / `410` / `404`. |
| `label` | | Shown in reports. |
| `priority` | | `high`, `normal` or `low`. Results are sorted by it. |

Lines whose first cell starts with `#` are ignored. JSON (`[{ "old": "/a", "expected": "/b" }]` or `["/a"]`) and plain
text (one URL per line) are also accepted.

Absolute URLs on an `--alias` origin are rewritten to the base, so you can keep production URLs in the inventory and
rehearse on staging.

## Supported HTTP checks

Every hop is a `GET` with `redirect: 'manual'` and a 15 second timeout.

| Observation | Source |
| --- | --- |
| Redirect status and target | `301`, `302`, `303`, `307`, `308` with a `Location` header, resolved against the current URL. |
| Final status | Any non-redirect response (or a redirect without `Location`). |
| Canonical | First `<link rel="canonical">` in the final HTML, resolved against the final URL. |
| Robots | All `<meta name="robots">` values plus the `X-Robots-Tag` header; `noindex` or `none` counts. |
| Links | Every `<a href>` except `mailto:`, `tel:`, `javascript:` and fragments. Only same-origin links are requested. |
| Loops | The first time a trace requests a URL it has already requested (exact match, so `/a` → `/a/` is not a loop). |

URL comparison lower-cases the host, drops default ports and fragments and, with `--trailing-slash ignore`, treats
`/a` and `/a/` as equal. Query strings are compared as-is.

## How a URL is classified

Checks run in this order; the first that applies decides the main issue, and warnings are added on top.

1. Loop → `redirect-loop`. Too many hops → `too-many-hops`. Transport error → `network-error`.
2. External final hop (not followed): compared with `expected` only.
3. `expected: gone`: passes on 410 or 404, otherwise `unexpected-status`.
4. Final 4xx/5xx: `missing-redirect` when there were no redirects, else `broken-redirect`.
5. Final 2xx: `wrong-target` when it isn't `expected`; `noindex`; `missing-canonical`; `canonical-mismatch` when the
   canonical isn't `expected` (or the final URL when there is no expected target or the target is already wrong; then
   it is only a warning).
6. Any other final status → `unexpected-status`.
7. Warnings: `temporary-redirect` for 302/303/307 hops, `redirect-chain` above `--max-redirects`, `broken-link`
   with `--check-links`.

A result is `fail` with any error, `warn` with only warnings, `pass` otherwise.

## Exit codes

| Code | When |
| --- | --- |
| `0` | No failing URL. Warnings are allowed unless `--strict`. Also for `--help`, `--version`, `serve` and `inventory`. |
| `1` | At least one failing URL, or any warning with `--strict`. |
| `2` | Usage or input error: unknown command or flag value, unreadable or empty inventory, invalid rules, missing or invalid fixture, no `--base` or `--fixture`. |

## Reports

| Format | Use |
| --- | --- |
| `text` | Terminal. Grouped by failure type, errors first, with a fix hint per group. Colour when stdout is a TTY. |
| `markdown` | Pull request comments and `$GITHUB_STEP_SUMMARY`. One table per failure type, passing URLs collapsed. |
| `json` | Machines. The full `Report` object: `summary`, `results` (with every hop), `links`, `graph`. |
| `html` | Humans. One self-contained file with no external assets. |

The `graph` merges all traces: `nodes` (URL, last status, `inventory`, `terminal`), `edges` (`from`, `to`, `status`)
and `cycles` (each distinct loop once, rotated to start at its smallest URL).

## Migration verification guide

A checklist for a real relaunch.

**Weeks before**

- [ ] Build the inventory from analytics landing pages, backlink tools, the sitemap and paid campaign URLs. Tag the
      top entry paths `high`.
- [ ] Decide a destination for every row; mark retired content `gone` rather than redirecting it to the homepage.
- [ ] Export the new site and draft the redirect map into a fixture. Run `check` until it passes.

**On staging**

- [ ] Deploy the rules and run `check --base <staging> --alias <production> --check-links --strict`.
- [ ] Fix templates, not just rules: canonicals, robots tags and internal links come from the new site.
- [ ] Keep the HTML report as the evidence for sign-off.

**Launch day**

- [ ] Run the same command against production right after the DNS or deploy switch.
- [ ] Re-run with the full inventory, not only the top paths, and keep the JSON report for later comparison.

**Weeks after**

- [ ] Add old URLs that show up in 404 logs and crawl-error reports to the inventory and re-run.
- [ ] Keep the check in CI so later rule changes can't reintroduce chains or loops.
