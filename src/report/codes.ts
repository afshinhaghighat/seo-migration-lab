import type { IssueCode, Severity } from '../types.js';

export interface IssueInfo {
  code: IssueCode;
  severity: Severity;
  title: string;
  /** What to do about it. */
  fix: string;
}

/** Every issue type, in the order reports list them (most serious first). */
export const ISSUE_TYPES: IssueInfo[] = [
  { code: 'redirect-loop', severity: 'error', title: 'Redirect loop', fix: 'Remove or retarget one rule in the cycle so the chain ends on a 200 page.' },
  { code: 'too-many-hops', severity: 'error', title: 'Too many hops', fix: 'Point the first rule straight at the final destination.' },
  { code: 'broken-redirect', severity: 'error', title: 'Broken redirect', fix: 'The rule points at a page that does not exist. Fix the target path or publish the page.' },
  { code: 'missing-redirect', severity: 'error', title: 'Missing redirect', fix: 'Add a rule for this old URL, or mark it `gone` in the inventory if it is retired on purpose.' },
  { code: 'wrong-target', severity: 'error', title: 'Wrong destination', fix: 'Retarget the rule to the expected page instead of a generic or unrelated one.' },
  { code: 'canonical-mismatch', severity: 'error', title: 'Canonical mismatch', fix: 'Make the destination page’s canonical link point at itself (the expected URL).' },
  { code: 'noindex', severity: 'error', title: 'Noindex on destination', fix: 'Remove the leftover robots noindex (meta tag or X-Robots-Tag header).' },
  { code: 'unexpected-status', severity: 'error', title: 'Unexpected status', fix: 'Check the server response for this URL.' },
  { code: 'network-error', severity: 'error', title: 'Network error', fix: 'The host did not answer. Check DNS, TLS and timeouts.' },
  { code: 'redirect-chain', severity: 'warning', title: 'Redirect chain', fix: 'Collapse the chain so the old URL redirects to the final page in one hop.' },
  { code: 'temporary-redirect', severity: 'warning', title: 'Temporary redirect', fix: 'Use 301 or 308 for permanent moves so search engines transfer signals.' },
  { code: 'missing-canonical', severity: 'warning', title: 'Missing canonical', fix: 'Add <link rel="canonical"> to the destination page.' },
  { code: 'broken-link', severity: 'warning', title: 'Broken internal link', fix: 'Update links on the destination page that lead to 4xx/5xx pages.' },
];

export const ISSUE_INFO = Object.fromEntries(ISSUE_TYPES.map((i) => [i.code, i])) as Record<IssueCode, IssueInfo>;
