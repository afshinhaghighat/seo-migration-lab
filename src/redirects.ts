/**
 * A small redirect-rule engine compatible with the common `_redirects` format
 * (Netlify, Cloudflare Pages): `from  to  [status][!]`, one rule per line.
 *
 * - `:name` matches one whole path segment and can be reused in the target.
 * - A trailing `*` matches the rest of the path and is available as `:splat`.
 * - Status defaults to 301. `200` rewrites (serves the target with a 200),
 *   `404`/`410` answer with that status.
 * - Rules are evaluated top to bottom; the first match wins. Trailing slashes are ignored when matching.
 */

export interface RedirectRule {
  from: string;
  to: string;
  status: number;
  /** `!` suffix. Kept for compatibility; rules always win over files in this engine. */
  force: boolean;
  /** 1-based line number in the source file, when parsed from text. */
  line?: number;
}

export interface RuleMatch {
  rule: RedirectRule;
  /** Target with placeholders filled in. */
  target: string;
}

export class RedirectParseError extends Error {
  constructor(
    message: string,
    public readonly line: number,
  ) {
    super(`Line ${line}: ${message}`);
    this.name = 'RedirectParseError';
  }
}

/** Parse a `_redirects` file. Blank lines and `#` comments are ignored. */
export function parseRedirects(source: string): RedirectRule[] {
  const rules: RedirectRule[] = [];
  source.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.replace(/(^|\s)#.*$/, '').trim();
    if (!line) return;
    const parts = line.split(/\s+/);
    if (parts.length < 2) throw new RedirectParseError(`expected "from to [status]" but got "${raw.trim()}"`, i + 1);
    const [from, to, statusPart] = parts as [string, string, string | undefined];
    if (!from.startsWith('/')) throw new RedirectParseError(`"from" must start with "/" (got "${from}")`, i + 1);
    let status = 301;
    let force = false;
    if (statusPart) {
      const m = /^(\d{3})(!?)$/.exec(statusPart);
      if (!m) throw new RedirectParseError(`invalid status "${statusPart}"`, i + 1);
      status = Number(m[1]);
      force = m[2] === '!';
    }
    rules.push({ from, to, status, force, line: i + 1 });
  });
  return rules;
}

/** Accept either `_redirects` text or a JSON array of `{ from, to, status? }`. */
export function loadRules(source: string): RedirectRule[] {
  const trimmed = source.trim();
  if (trimmed.startsWith('[')) {
    const data = JSON.parse(trimmed) as Array<Partial<RedirectRule>>;
    return data.map((r, i) => {
      if (typeof r.from !== 'string' || typeof r.to !== 'string') {
        throw new RedirectParseError('each rule needs string "from" and "to"', i + 1);
      }
      return { from: r.from, to: r.to, status: r.status ?? 301, force: Boolean(r.force), line: i + 1 };
    });
  }
  return parseRedirects(source);
}

/** Serialize rules back to `_redirects` text. */
export function formatRedirects(rules: RedirectRule[]): string {
  const width = Math.max(0, ...rules.map((r) => r.from.length)) + 2;
  return rules.map((r) => `${r.from.padEnd(width)}${r.to}  ${r.status}${r.force ? '!' : ''}`).join('\n') + '\n';
}

function trimSlash(path: string): string {
  return path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
}

/** Match a request path (without query) against one rule. */
export function matchRule(rule: RedirectRule, path: string): RuleMatch | null {
  const pattern = trimSlash(rule.from).split('/');
  const segments = trimSlash(path).split('/');
  const params: Record<string, string> = {};
  for (let i = 0; i < pattern.length; i++) {
    const p = pattern[i]!;
    if (p === '*' && i === pattern.length - 1) {
      params.splat = segments.slice(i).join('/');
      return { rule, target: fill(rule.to, params) };
    }
    const s = segments[i];
    if (s === undefined) return null;
    if (p.startsWith(':')) {
      if (!s) return null;
      params[p.slice(1)] = decodeURIComponent(s);
    } else if (p !== s) {
      return null;
    }
  }
  if (segments.length !== pattern.length) return null;
  return { rule, target: fill(rule.to, params) };
}

function fill(target: string, params: Record<string, string>): string {
  return target.replace(/:([A-Za-z_][A-Za-z0-9_]*)/g, (whole, name: string) =>
    name in params ? params[name]! : whole,
  ).replace(/(?<!:)\/{2,}/g, '/');
}

/** First rule that matches the path, or null. */
export function findRule(rules: RedirectRule[], path: string): RuleMatch | null {
  for (const rule of rules) {
    const m = matchRule(rule, path);
    if (m) return m;
  }
  return null;
}
