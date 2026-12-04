import type { Report } from '../types.js';
import { displayUrl } from '../url.js';
import { formatTrace, groupByIssue } from './group.js';

const esc = (s: string) => s.replace(/\|/g, '\\|');

/** Markdown report, handy for pull request comments and CI job summaries. */
export function formatMarkdownReport(report: Report): string {
  const show = (u: string) => displayUrl(u, report.base);
  const s = report.summary;
  const out: string[] = [];
  out.push(`## SEO Migration Lab report`);
  out.push('');
  out.push(`**${s.total}** old URLs · ❌ **${s.fail}** failing · ⚠️ **${s.warn}** warning · ✅ **${s.pass}** passing`);
  out.push('');
  out.push(`Target: \`${report.target ?? report.base}\``);
  for (const g of groupByIssue(report)) {
    out.push('');
    out.push(`### ${g.info.severity === 'error' ? '❌' : '⚠️'} ${g.info.title} (${g.results.length})`);
    out.push('');
    out.push(`_${g.info.fix}_`);
    out.push('');
    out.push('| Old URL | Expected | Actual |');
    out.push('| --- | --- | --- |');
    for (const r of g.results) {
      const expected = r.expected ? (r.expected === 'gone' ? 'gone' : show(r.expected)) : '—';
      out.push(`| \`${esc(show(r.url))}\` | \`${esc(expected)}\` | ${esc(formatTrace(r, show))} |`);
    }
  }
  const passing = report.results.filter((r) => r.status === 'pass');
  if (passing.length) {
    out.push('');
    out.push(`<details><summary>✅ ${passing.length} passing</summary>`);
    out.push('');
    for (const r of passing) out.push(`- \`${show(r.url)}\` → \`${show(r.finalUrl ?? '')}\``);
    out.push('');
    out.push('</details>');
  }
  return out.join('\n') + '\n';
}

/** Pretty-printed JSON report. */
export function formatJsonReport(report: Report): string {
  return JSON.stringify(report, null, 2) + '\n';
}
