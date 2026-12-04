import { findRule, type RedirectRule } from './redirects.js';
import type { Transport, TransportResponse } from './types.js';

/** An in-memory site: HTML files keyed by relative path plus redirect rules. */
export interface FixtureSite {
  /** Origin the site answers on, e.g. `https://www.example.com`. */
  origin: string;
  /** File contents keyed by relative path (`gear/tents/index.html`). */
  pages: Record<string, string>;
  redirects: RedirectRule[];
}

export class ExternalHostError extends Error {
  constructor(url: string) {
    super(`No fixture answers for ${new URL(url).origin}`);
    this.name = 'ExternalHostError';
  }
}

const HTML = { 'content-type': 'text/html; charset=utf-8' };

/** Find the file a path maps to: exact file, `.html`, or `index.html` in a folder. */
export function lookupPage(pages: Record<string, string>, pathname: string): string | undefined {
  let path: string;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    path = pathname;
  }
  const rel = path.replace(/^\/+/, '');
  const candidates = rel === '' ? ['index.html'] : rel.endsWith('/') ? [`${rel}index.html`] : [rel, `${rel}.html`, `${rel}/index.html`];
  for (const c of candidates) if (c in pages) return c;
  return undefined;
}

/**
 * Answer one request the way a static host with a `_redirects` file would.
 * Rules are evaluated before files (as if every rule were forced).
 */
export function resolveFixtureRequest(site: FixtureSite, input: string): TransportResponse {
  const url = new URL(input);
  if (url.origin !== new URL(site.origin).origin) throw new ExternalHostError(input);

  const match = findRule(site.redirects, url.pathname);
  if (match) {
    const { status } = match.rule;
    if (status >= 300 && status < 400) {
      let location = match.target;
      if (url.search && !location.includes('?')) location += url.search;
      return { status, headers: { location } };
    }
    if (status === 200) {
      const file = lookupPage(site.pages, new URL(match.target, site.origin).pathname);
      if (file) return { status: 200, headers: { ...HTML }, body: site.pages[file] };
      return notFound(site);
    }
    return { status, headers: { ...HTML }, body: site.pages['404.html'] ?? '' };
  }

  const file = lookupPage(site.pages, url.pathname);
  if (file) {
    const isHtml = file.endsWith('.html');
    return {
      status: 200,
      headers: isHtml ? { ...HTML } : { 'content-type': 'application/octet-stream' },
      body: site.pages[file],
    };
  }
  return notFound(site);
}

function notFound(site: FixtureSite): TransportResponse {
  return { status: 404, headers: { ...HTML }, body: site.pages['404.html'] ?? '<h1>Not found</h1>' };
}

/** A transport that answers from an in-memory fixture. Works in Node and in the browser. */
export function createFixtureTransport(site: FixtureSite, options: { latencyMs?: number } = {}): Transport {
  return {
    async request(url) {
      if (options.latencyMs) await new Promise((r) => setTimeout(r, options.latencyMs));
      return resolveFixtureRequest(site, url);
    },
  };
}

export interface FetchTransportOptions {
  /** Extra request headers (e.g. a staging auth header). */
  headers?: Record<string, string>;
  /** Per-request timeout in milliseconds. Default 15000. */
  timeoutMs?: number;
  userAgent?: string;
}

/** A transport backed by `fetch` that never follows redirects itself. */
export function createFetchTransport(options: FetchTransportOptions = {}): Transport {
  const timeoutMs = options.timeoutMs ?? 15000;
  return {
    async request(url) {
      const res = await fetch(url, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(timeoutMs),
        headers: { 'user-agent': options.userAgent ?? 'seo-migration-lab', ...options.headers },
      });
      const headers: Record<string, string> = {};
      res.headers.forEach((value, key) => {
        headers[key.toLowerCase()] = value;
      });
      const type = headers['content-type'] ?? '';
      const body = res.status >= 200 && res.status < 300 && /html/i.test(type) ? await res.text() : undefined;
      if (body === undefined) await res.body?.cancel().catch(() => {});
      return { status: res.status, headers, body };
    },
  };
}
