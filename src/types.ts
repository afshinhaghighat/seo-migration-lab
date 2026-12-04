/** One row of the migration inventory: an old URL and where it should end up. */
export interface MigrationEntry {
  /** The old URL or path that must keep working (e.g. `/shop/tents/alpine-2p.html`). */
  old: string;
  /**
   * Where the old URL should land after all redirects. A path or absolute URL,
   * or the special value `gone` for URLs that are retired on purpose (410/404).
   * When omitted, any final 200 with a self-referencing canonical passes.
   */
  expected?: string;
  /** Free-form label shown in reports (page title, section, owner...). */
  label?: string;
  /** How much the URL matters (e.g. traffic tier). Used to sort reports. */
  priority?: Priority;
}

export type Priority = 'high' | 'normal' | 'low';

/** A minimal HTTP response as seen by the checker. */
export interface TransportResponse {
  status: number;
  /** Lower-cased header names. */
  headers: Record<string, string>;
  /** Response body. Only needed for successful HTML responses. */
  body?: string;
}

/** Anything that can answer a single, non-following GET request. */
export interface Transport {
  request(url: string): Promise<TransportResponse>;
}

export type HopKind = 'redirect' | 'final' | 'error' | 'external';

/** One observed request in a redirect trace. */
export interface Hop {
  url: string;
  status: number;
  kind: HopKind;
  /** Resolved absolute `Location` target for redirects. */
  location?: string;
  /** Error message for network failures. */
  error?: string;
}

export type Severity = 'error' | 'warning';

export type IssueCode =
  | 'missing-redirect'
  | 'broken-redirect'
  | 'redirect-loop'
  | 'too-many-hops'
  | 'wrong-target'
  | 'canonical-mismatch'
  | 'noindex'
  | 'network-error'
  | 'unexpected-status'
  | 'redirect-chain'
  | 'temporary-redirect'
  | 'missing-canonical'
  | 'broken-link';

export interface Issue {
  code: IssueCode;
  severity: Severity;
  message: string;
  /** URLs involved, e.g. the members of a redirect cycle. */
  urls?: string[];
}

export type ResultStatus = 'pass' | 'warn' | 'fail';

/** Facts extracted from the final HTML page. */
export interface PageFacts {
  canonical?: string;
  robots?: string;
  title?: string;
  links: string[];
}

export interface UrlResult {
  entry: MigrationEntry;
  /** Absolute old URL that was requested. */
  url: string;
  /** Absolute expected URL (or `gone`). */
  expected?: string;
  hops: Hop[];
  finalUrl?: string;
  finalStatus?: number;
  /** Number of redirects followed. */
  redirects: number;
  page?: PageFacts;
  /** Members of the redirect cycle, in visiting order, when a loop was found. */
  cycle?: string[];
  issues: Issue[];
  status: ResultStatus;
}

export interface GraphNode {
  url: string;
  /** Status code observed for this URL (0 when it was never requested or failed). */
  status: number;
  /** True when the URL is an old URL from the inventory. */
  inventory: boolean;
  /** True when at least one trace ended on this URL. */
  terminal: boolean;
}

export interface GraphEdge {
  from: string;
  to: string;
  status: number;
}

export interface RequestGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  /** Every distinct redirect cycle, each listed once. */
  cycles: string[][];
}

export interface LinkResult {
  url: string;
  status: number;
  /** Final pages that link to this URL. */
  foundOn: string[];
  ok: boolean;
}

export interface CheckOptions {
  /** Base origin that relative inventory paths and expected targets resolve against. */
  base: string;
  /** Transport to use. Defaults to `fetch` with `redirect: 'manual'`. */
  transport?: Transport;
  /** Other origins that should be treated as the base origin (old production domain, www/non-www...). */
  aliases?: string[];
  /** Stop following after this many requests per URL. Default 10. */
  maxHops?: number;
  /** More redirects than this is reported as a chain. Default 1. */
  maxRedirects?: number;
  /** `ignore` (default) treats `/a` and `/a/` as the same URL. */
  trailingSlash?: 'ignore' | 'strict';
  /** Also request internal links found on destination pages. Default false. */
  checkLinks?: boolean;
  /** Request redirect targets on other origins instead of stopping at them. Default false. */
  followExternal?: boolean;
  /** Parallel URL checks. Default 4. */
  concurrency?: number;
  /** Called after each URL finishes. */
  onResult?: (result: UrlResult, done: number, total: number) => void;
}

export interface ReportSummary {
  total: number;
  pass: number;
  warn: number;
  fail: number;
  byCode: Partial<Record<IssueCode, number>>;
}

export interface Report {
  tool: 'seo-migration-lab';
  version: string;
  generatedAt: string;
  base: string;
  /** Free-form description of what was checked (fixture name, scenario, origin...). */
  target?: string;
  options: Required<Pick<CheckOptions, 'maxHops' | 'maxRedirects' | 'trailingSlash' | 'checkLinks'>> & {
    aliases: string[];
  };
  summary: ReportSummary;
  results: UrlResult[];
  links: LinkResult[];
  graph: RequestGraph;
}
