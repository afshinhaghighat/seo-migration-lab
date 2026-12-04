/** URL helpers shared by the checker, the redirect engine and the reports. */

export interface UrlContext {
  base: string;
  aliases?: string[];
  trailingSlash?: 'ignore' | 'strict';
}

/** Resolve a path or URL against a base, mapping alias origins onto the base origin. */
export function resolveUrl(input: string, ctx: UrlContext, relativeTo?: string): string {
  const url = new URL(input.trim(), relativeTo ?? ctx.base);
  url.hash = '';
  const baseOrigin = new URL(ctx.base).origin;
  if (url.origin !== baseOrigin && ctx.aliases?.some((a) => sameOrigin(a, url.origin))) {
    const b = new URL(ctx.base);
    url.protocol = b.protocol;
    url.host = b.host;
  }
  return url.href;
}

function sameOrigin(a: string, b: string): boolean {
  try {
    return new URL(a).origin === new URL(b).origin;
  } catch {
    return false;
  }
}

/** A comparison key: lower-case host, no default port, no fragment, optional trailing-slash folding. */
export function urlKey(input: string, trailingSlash: 'ignore' | 'strict' = 'ignore'): string {
  const url = new URL(input);
  url.hash = '';
  let path = url.pathname;
  if (trailingSlash === 'ignore' && path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
  return `${url.protocol}//${url.host.toLowerCase()}${path}${url.search}`;
}

export function sameUrl(a: string, b: string, trailingSlash: 'ignore' | 'strict' = 'ignore'): boolean {
  return urlKey(a, trailingSlash) === urlKey(b, trailingSlash);
}

/** Show a URL as a path when it is on the base origin, otherwise as the full URL. */
export function displayUrl(input: string, base?: string): string {
  if (!base) return input;
  try {
    const url = new URL(input);
    if (url.origin === new URL(base).origin) return `${url.pathname}${url.search}`;
    return url.href;
  } catch {
    return input;
  }
}

export function isRedirectStatus(status: number): boolean {
  return status === 301 || status === 302 || status === 303 || status === 307 || status === 308;
}

export function isPermanentRedirect(status: number): boolean {
  return status === 301 || status === 308;
}
