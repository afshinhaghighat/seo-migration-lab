import type { Report, ResultStatus } from '../types.js';
import { displayUrl } from '../url.js';
import { formatTrace, groupByIssue } from './group.js';

export interface TextReportOptions {
  /** Use ANSI colours. Default false. */
  color?: boolean;
  /** Only list results with at least this status. Default `warn`. */
  minStatus?: ResultStatus;
}

const ANSI = { red: 31, yellow: 33, green: 32, dim: 2, bold: 1, cyan: 36 } as const;

/** Human-readable report grouped by failure type, as printed by the CLI. */
export function formatTextReport(report: Report, options: TextReportOptions = {}): string {
  const paint = (c: keyof typeof ANSI, s: string) => (options.color ? `\x1b[${ANSI[c]}m${s}\x1b[0m` : s);
  const show = (u: string) => displayUrl(u, report.base);
  const s = report.summary;
  const out: string[] = [];

  out.push(paint('bold', `SEO Migration Lab · ${s.total} old URL${s.total === 1 ? '' : 's'} checked`));
  out.push(paint('dim', `Target: ${report.target ?? report.base}`));
  out.push('');
  out.push(
    `${paint('red', `✖ ${s.fail} failing`)}   ${paint('yellow', `▲ ${s.warn} warning`)}   ${paint('green', `✔ ${s.pass} passing`)}`,
  );

  const groups = groupByIssue(report).filter(
    (g) => options.minStatus !== 'fail' || g.info.severity === 'error',
  );
  for (const g of groups) {
    const colour = g.info.severity === 'error' ? 'red' : 'yellow';
    out.push('');
    out.push(paint(colour, paint('bold', `${g.info.title} (${g.results.length})`)) + paint('dim', `  ${g.info.code}`));
    for (const r of g.results) {
      const issue = r.issues.find((i) => i.code === g.info.code)!;
      out.push(`  ${show(r.url)}${r.entry.label ? paint('dim', `  · ${r.entry.label}`) : ''}`);
      if (r.expected) out.push(`    ${paint('dim', 'expected')}  ${r.expected === 'gone' ? 'gone (410/404)' : show(r.expected)}`);
      out.push(`    ${paint('dim', 'actual  ')}  ${formatTrace(r, show)}`);
      out.push(`    ${paint('dim', 'why     ')}  ${issue.message.replaceAll(report.base.replace(/\/$/, ''), '')}`);
    }
    out.push(paint('dim', `  → ${g.info.fix}`));
  }

  if (options.minStatus === 'pass') {
    const passing = report.results.filter((r) => r.status === 'pass');
    if (passing.length) {
      out.push('');
      out.push(paint('green', paint('bold', `Passing (${passing.length})`)));
      for (const r of passing) out.push(`  ${show(r.url)} → ${show(r.finalUrl ?? '')}`);
    }
  }

  if (report.graph.cycles.length) {
    out.push('');
    out.push(paint('bold', 'Cycles'));
    for (const c of report.graph.cycles) out.push(`  ${[...c, c[0]!].map(show).join(' → ')}`);
  }

  out.push('');
  out.push(
    s.fail
      ? paint('red', `Migration check failed: ${s.fail} of ${s.total} URLs lose their entry path.`)
      : s.warn
        ? paint('yellow', `Migration check passed with ${s.warn} warning${s.warn === 1 ? '' : 's'}.`)
        : paint('green', 'Migration check passed. Every old URL reaches its canonical destination.'),
  );
  return out.join('\n') + '\n';
}
