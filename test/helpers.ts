import { createFixtureTransport, type FixtureSite } from '../src/transport.js';
import { parseRedirects } from '../src/redirects.js';

export const ORIGIN = 'https://example.test';

export const html = (opts: { canonical?: string | null; robots?: string; links?: string[]; title?: string } = {}) =>
  `<!doctype html><html><head><title>${opts.title ?? 'Page'}</title>${
    opts.canonical === null || opts.canonical === undefined ? '' : `<link rel="canonical" href="${opts.canonical}">`
  }${opts.robots ? `<meta name="robots" content="${opts.robots}">` : ''}</head><body>${(opts.links ?? [])
    .map((l) => `<a href="${l}">x</a>`)
    .join('')}</body></html>`;

/** A page whose canonical points at itself. */
export const selfPage = (path: string, extra: Parameters<typeof html>[0] = {}) => html({ canonical: ORIGIN + path, ...extra });

export function site(pages: Record<string, string>, redirects = ''): FixtureSite {
  return { origin: ORIGIN, pages, redirects: parseRedirects(redirects) };
}

export function transportFor(pages: Record<string, string>, redirects = '') {
  return createFixtureTransport(site(pages, redirects));
}
