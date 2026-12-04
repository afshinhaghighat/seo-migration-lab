import type { IssueCode, Report, UrlResult } from '../types.js';
import { ISSUE_TYPES, type IssueInfo } from './codes.js';

export interface IssueGroup {
  info: IssueInfo;
  results: UrlResult[];
}

/** Group failing/warning results by issue type, most serious type first. A result can appear in several groups. */
export function groupByIssue(report: Report, codes?: IssueCode[]): IssueGroup[] {
  return ISSUE_TYPES.filter((info) => !codes || codes.includes(info.code))
    .map((info) => ({ info, results: report.results.filter((r) => r.issues.some((i) => i.code === info.code)) }))
    .filter((g) => g.results.length > 0);
}

/**
 * Compact trace: `301 → /b, 302 → /c (200)`. Loops end with `↺ loop`,
 * a direct answer is just its status code.
 */
export function formatTrace(result: UrlResult, show: (url: string) => string): string {
  const parts: string[] = [];
  for (const hop of result.hops) {
    if (hop.kind === 'redirect') parts.push(`${hop.status} → ${show(hop.location ?? '')}`);
  }
  const last = result.hops[result.hops.length - 1];
  let tail = '';
  if (result.cycle) tail = ' ↺ loop';
  else if (!last) tail = '';
  else if (last.kind === 'error') tail = parts.length ? ` (error: ${last.error})` : `error: ${last.error}`;
  else if (last.kind === 'external') tail = ' (external, not followed)';
  else if (last.kind === 'final') tail = parts.length ? ` (${last.status})` : String(last.status);
  else if (result.issues.some((i) => i.code === 'too-many-hops')) tail = ' … gave up';
  return parts.join(', ') + tail;
}
