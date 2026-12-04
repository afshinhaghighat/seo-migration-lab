import { buildGraph } from './graph.js';
import { hasNoindex, inspectHtml } from './html.js';
import { createFetchTransport } from './transport.js';
import type {
  CheckOptions,
  Hop,
  Issue,
  LinkResult,
  MigrationEntry,
  PageFacts,
  Report,
  ResultStatus,
  Transport,
  TransportResponse,
  UrlResult,
} from './types.js';
import { isPermanentRedirect, isRedirectStatus, resolveUrl, sameUrl, type UrlContext } from './url.js';
import { VERSION } from './version.js';

/** Raw outcome of following one URL. */
export interface Trace {
  hops: Hop[];
  cycle?: string[];
  tooManyHops?: boolean;
  final?: TransportResponse;
}

const GONE = new Set(['gone', '410', '404']);

/** Follow one URL hop by hop without ever looping forever. */
export async function traceUrl(
  start: string,
  transport: Transport,
  ctx: UrlContext & { maxHops: number; followExternal?: boolean },
): Promise<Trace> {
  const hops: Hop[] = [];
  const seen = new Map<string, number>();
  const baseOrigin = new URL(ctx.base).origin;
  let url = start;

  for (;;) {
    const at = seen.get(url);
    if (at !== undefined) return { hops, cycle: hops.slice(at).map((h) => h.url) };
    if (hops.length >= ctx.maxHops) return { hops, tooManyHops: true };
    if (hops.length > 0 && !ctx.followExternal && new URL(url).origin !== baseOrigin) {
      hops.push({ url, status: 0, kind: 'external' });
      return { hops };
    }
    seen.set(url, hops.length);

    let res: TransportResponse;
    try {
      res = await transport.request(url);
    } catch (err) {
      hops.push({ url, status: 0, kind: 'error', error: err instanceof Error ? err.message : String(err) });
      return { hops };
    }

    const location = res.headers.location;
    if (isRedirectStatus(res.status) && location) {
      const next = resolveUrl(location, ctx, url);
      hops.push({ url, status: res.status, kind: 'redirect', location: next });
      url = next;
      continue;
    }
    hops.push({ url, status: res.status, kind: 'final' });
    return { hops, final: res };
  }
}

function statusOf(issues: Issue[]): ResultStatus {
  if (issues.some((i) => i.severity === 'error')) return 'fail';
  if (issues.length) return 'warn';
  return 'pass';
}

/** Turn a trace into a classified result for one inventory entry. */
export function classify(
  entry: MigrationEntry,
  url: string,
  trace: Trace,
  ctx: UrlContext & { maxRedirects: number },
): UrlResult {
  const issues: Issue[] = [];
  const hops = trace.hops;
  const redirectHops = hops.filter((h) => h.kind === 'redirect');
  const last = hops[hops.length - 1];
  const ts = ctx.trailingSlash ?? 'ignore';
  const gone = entry.expected !== undefined && GONE.has(entry.expected.toLowerCase());
  const expected = entry.expected === undefined ? undefined : gone ? 'gone' : resolveUrl(entry.expected, ctx);

  const result: UrlResult = {
    entry,
    url,
    expected,
    hops,
    redirects: redirectHops.length,
    issues,
    status: 'pass',
  };

  if (trace.cycle) {
    result.cycle = trace.cycle;
    issues.push({
      code: 'redirect-loop',
      severity: 'error',
      message: `Redirect loop between ${trace.cycle.length} URL${trace.cycle.length === 1 ? '' : 's'}.`,
      urls: trace.cycle,
    });
  } else if (trace.tooManyHops) {
    issues.push({
      code: 'too-many-hops',
      severity: 'error',
      message: `Gave up after ${hops.length} requests without reaching a final page.`,
      urls: hops.map((h) => h.url),
    });
  } else if (last?.kind === 'error') {
    issues.push({ code: 'network-error', severity: 'error', message: `Request failed: ${last.error}`, urls: [last.url] });
  } else if (last) {
    result.finalUrl = last.url;
    result.finalStatus = last.status;

    if (last.kind === 'external') {
      if (expected && expected !== 'gone' && !sameUrl(expected, last.url, ts)) {
        issues.push({ code: 'wrong-target', severity: 'error', message: `Lands on external ${last.url}.`, urls: [last.url] });
      }
    } else if (gone) {
      if (last.status !== 410 && last.status !== 404) {
        issues.push({
          code: 'unexpected-status',
          severity: 'error',
          message: `Expected the URL to be retired (410/404) but it answers ${last.status}.`,
          urls: [last.url],
        });
      }
    } else if (last.status >= 400) {
      issues.push(
        redirectHops.length === 0
          ? { code: 'missing-redirect', severity: 'error', message: `No redirect: the old URL answers ${last.status}.`, urls: [last.url] }
          : {
              code: 'broken-redirect',
              severity: 'error',
              message: `Redirect leads to ${last.status} at ${last.url}.`,
              urls: [last.url],
            },
      );
    } else if (last.status >= 200 && last.status < 300) {
      const wrongTarget = Boolean(expected && !sameUrl(expected, last.url, ts));
      if (wrongTarget) {
        issues.push({
          code: 'wrong-target',
          severity: 'error',
          message: `Lands on ${last.url} instead of ${expected}.`,
          urls: [last.url, expected!],
        });
      }
      const body = trace.final?.body;
      if (body !== undefined) {
        const page: PageFacts = inspectHtml(body);
        result.page = page;
        if (hasNoindex(page.robots, trace.final?.headers['x-robots-tag'])) {
          issues.push({ code: 'noindex', severity: 'error', message: 'Destination page is marked noindex.', urls: [last.url] });
        }
        // When the destination is already wrong, judge the canonical against the page it landed on.
        const want = expected && !wrongTarget ? expected : last.url;
        if (!page.canonical) {
          issues.push({ code: 'missing-canonical', severity: 'warning', message: 'Destination page has no canonical link.' });
        } else {
          const canonical = resolveUrl(page.canonical, ctx, last.url);
          if (!sameUrl(canonical, want, ts)) {
            issues.push({
              code: 'canonical-mismatch',
              severity: expected && !wrongTarget ? 'error' : 'warning',
              message: `Canonical points to ${canonical} instead of ${want}.`,
              urls: [canonical, want],
            });
          }
        }
      }
    } else {
      issues.push({
        code: 'unexpected-status',
        severity: 'error',
        message: `Unexpected final status ${last.status}.`,
        urls: [last.url],
      });
    }
  }

  const temporary = redirectHops.filter((h) => !isPermanentRedirect(h.status));
  if (temporary.length && !trace.cycle) {
    issues.push({
      code: 'temporary-redirect',
      severity: 'warning',
      message: `${temporary.map((h) => h.status).join(', ')} used where a permanent 301/308 is expected.`,
      urls: temporary.map((h) => h.url),
    });
  }
  if (redirectHops.length > ctx.maxRedirects && !trace.cycle && !trace.tooManyHops) {
    issues.push({
      code: 'redirect-chain',
      severity: 'warning',
      message: `${redirectHops.length} redirects in a row (limit ${ctx.maxRedirects}).`,
      urls: hops.map((h) => h.url),
    });
  }

  result.status = statusOf(issues);
  return result;
}

async function pool<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!, i);
    }
  });
  await Promise.all(workers);
  return out;
}

const PRIORITY_ORDER = { high: 0, normal: 1, low: 2 } as const;

/** Check every inventory entry and build the full report. */
export async function runMigrationCheck(
  entries: MigrationEntry[],
  options: CheckOptions & { target?: string },
): Promise<Report> {
  const transport = options.transport ?? createFetchTransport();
  const ctx = {
    base: options.base,
    aliases: options.aliases ?? [],
    trailingSlash: options.trailingSlash ?? 'ignore',
    maxHops: options.maxHops ?? 10,
    maxRedirects: options.maxRedirects ?? 1,
    followExternal: options.followExternal ?? false,
  } as const;

  const traces = new Map<string, Promise<Trace>>();
  const trace = (url: string) => {
    let t = traces.get(url);
    if (!t) {
      t = traceUrl(url, transport, ctx);
      traces.set(url, t);
    }
    return t;
  };

  let done = 0;
  const results = await pool(entries, options.concurrency ?? 4, async (entry) => {
    const url = resolveUrl(entry.old, ctx);
    const result = classify(entry, url, await trace(url), ctx);
    options.onResult?.(result, ++done, entries.length);
    return result;
  });

  const links: LinkResult[] = [];
  if (options.checkLinks) {
    const baseOrigin = new URL(ctx.base).origin;
    const foundOn = new Map<string, Set<string>>();
    for (const r of results) {
      if (!r.page || !r.finalUrl) continue;
      for (const href of r.page.links) {
        let target: string;
        try {
          target = resolveUrl(href, ctx, r.finalUrl);
        } catch {
          continue;
        }
        if (new URL(target).origin !== baseOrigin) continue;
        if (!foundOn.has(target)) foundOn.set(target, new Set());
        foundOn.get(target)!.add(r.finalUrl);
      }
    }
    const targets = [...foundOn.keys()].sort();
    const checked = await pool(targets, options.concurrency ?? 4, async (url) => {
      const t = await trace(url);
      const last = t.hops[t.hops.length - 1];
      const status = last?.status ?? 0;
      const ok = !t.cycle && !t.tooManyHops && last?.kind !== 'error' && status >= 200 && status < 400;
      return { url, status, foundOn: [...foundOn.get(url)!].sort(), ok } satisfies LinkResult;
    });
    links.push(...checked);
    const broken = checked.filter((l) => !l.ok);
    for (const r of results) {
      if (!r.finalUrl) continue;
      const bad = broken.filter((l) => l.foundOn.includes(r.finalUrl!));
      if (!bad.length) continue;
      r.issues.push({
        code: 'broken-link',
        severity: 'warning',
        message: `Destination page links to ${bad.length} broken URL${bad.length === 1 ? '' : 's'}.`,
        urls: bad.map((l) => l.url),
      });
      r.status = statusOf(r.issues);
    }
  }

  const byCode: Report['summary']['byCode'] = {};
  for (const r of results) for (const i of r.issues) byCode[i.code] = (byCode[i.code] ?? 0) + 1;

  const sorted = [...results].sort(
    (a, b) =>
      PRIORITY_ORDER[a.entry.priority ?? 'normal'] - PRIORITY_ORDER[b.entry.priority ?? 'normal'],
  );

  return {
    tool: 'seo-migration-lab',
    version: VERSION,
    generatedAt: new Date().toISOString(),
    base: ctx.base,
    target: options.target,
    options: {
      maxHops: ctx.maxHops,
      maxRedirects: ctx.maxRedirects,
      trailingSlash: ctx.trailingSlash,
      checkLinks: Boolean(options.checkLinks),
      aliases: [...ctx.aliases],
    },
    summary: {
      total: results.length,
      pass: results.filter((r) => r.status === 'pass').length,
      warn: results.filter((r) => r.status === 'warn').length,
      fail: results.filter((r) => r.status === 'fail').length,
      byCode,
    },
    results: sorted,
    links,
    graph: buildGraph(results),
  };
}

/** Exit code convention used by the CLI: 0 clean, 1 failures (or warnings with `strict`). */
export function exitCodeFor(report: Report, strict = false): 0 | 1 {
  if (report.summary.fail > 0) return 1;
  if (strict && report.summary.warn > 0) return 1;
  return 0;
}
