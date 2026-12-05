import type { Report, UrlResult } from '../types.js';
import { displayUrl } from '../url.js';
import { groupByIssue } from './group.js';

const h = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function route(r: UrlResult, show: (u: string) => string): string {
  const stops = r.hops
    .map((hop) => {
      const cls = hop.kind === 'redirect' ? (hop.status === 301 || hop.status === 308 ? 'perm' : 'temp') : hop.status >= 400 || hop.kind === 'error' ? 'bad' : 'ok';
      const label = hop.kind === 'error' ? 'ERR' : hop.kind === 'external' ? 'EXT' : String(hop.status);
      return `<li class="stop ${cls}"><span class="code">${label}</span><span class="u">${h(show(hop.url))}</span></li>`;
    })
    .join('');
  const loop = r.cycle ? `<li class="stop bad"><span class="code">↺</span><span class="u">back to ${h(show(r.cycle[0]!))}</span></li>` : '';
  return `<ol class="route">${stops}${loop}</ol>`;
}

/** Self-contained HTML report (no external assets) for sharing with a team. */
export function formatHtmlReport(report: Report): string {
  const show = (u: string) => displayUrl(u, report.base);
  const s = report.summary;
  const groups = groupByIssue(report)
    .map(
      (g) => `
  <section class="group ${g.info.severity}">
    <h2><span class="dot"></span>${h(g.info.title)} <small>${g.results.length}</small></h2>
    <p class="fix">${h(g.info.fix)}</p>
    ${g.results
      .map((r) => {
        const issue = r.issues.find((i) => i.code === g.info.code)!;
        return `<article>
      <header><code>${h(show(r.url))}</code>${r.entry.label ? `<span class="label">${h(r.entry.label)}</span>` : ''}</header>
      <dl><dt>Expected</dt><dd>${r.expected ? h(r.expected === 'gone' ? 'gone (410/404)' : show(r.expected)) : '—'}</dd>
      <dt>Why</dt><dd>${h(issue.message.replaceAll(report.base.replace(/\/$/, ''), ''))}</dd></dl>
      ${route(r, show)}
    </article>`;
      })
      .join('')}
  </section>`,
    )
    .join('');
  const passing = report.results.filter((r) => r.status === 'pass');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>SEO migration report</title>
<style>
:root{--bg:#f5f7fa;--card:#ffffff;--ink:#0b1f3a;--muted:#5f6b7e;--line:#d8dee8;--red:#c81f1f;--amber:#ca8a04;--green:#137238;--blue:#1d4fd8}
@media (prefers-color-scheme:dark){:root{--bg:#0a1628;--card:#13233d;--ink:#eef2f8;--muted:#9aa6bb;--line:#24344f}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:980px;margin:0 auto;padding:32px 16px 64px}
h1{font-size:28px;margin:0 0 4px}.sub{color:var(--muted);margin:0 0 24px}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;margin-bottom:32px}
.tile{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px 16px}.tile b{display:block;font-size:30px}
.tile.fail b{color:var(--red)}.tile.warn b{color:var(--amber)}.tile.pass b{color:var(--green)}
.group{margin:28px 0}.group h2{display:flex;align-items:center;gap:10px;font-size:18px;margin:0}
.group h2 small{background:var(--line);border-radius:99px;padding:0 10px;font-size:13px}
.dot{width:12px;height:12px;border-radius:50%;background:var(--red)}.warning .dot{background:var(--amber)}
.fix{color:var(--muted);margin:4px 0 12px}
article{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px 16px;margin:10px 0}
article header{display:flex;flex-wrap:wrap;gap:8px;align-items:center}code{font:13px ui-monospace,Menlo,Consolas,monospace;overflow-wrap:anywhere}
.label{color:var(--muted);font-size:13px}dl{display:grid;grid-template-columns:80px 1fr;gap:2px 12px;margin:8px 0;font-size:14px}dt{color:var(--muted)}dd{margin:0;overflow-wrap:anywhere}
.route{list-style:none;display:flex;flex-wrap:wrap;gap:0;padding:0;margin:10px 0 0}
.stop{display:flex;align-items:center;gap:6px;padding:4px 10px 4px 4px;position:relative;font-size:13px}
.stop+.stop::before{content:"";width:18px;height:3px;background:var(--line);margin-right:4px}
.code{display:inline-grid;place-items:center;min-width:36px;height:24px;border-radius:12px;color:#fff;font-weight:700;font-size:12px;background:var(--blue)}
.temp .code{background:var(--amber)}.bad .code{background:var(--red)}.ok .code{background:var(--green)}
.u{font-family:ui-monospace,Menlo,Consolas,monospace;overflow-wrap:anywhere}
details{margin-top:28px}footer{margin-top:40px;color:var(--muted);font-size:13px}
</style>
</head>
<body>
<main>
  <h1>SEO migration report</h1>
  <p class="sub">${h(report.target ?? report.base)} · generated ${h(report.generatedAt)}</p>
  <div class="tiles">
    <div class="tile"><span>Old URLs</span><b>${s.total}</b></div>
    <div class="tile fail"><span>Failing</span><b>${s.fail}</b></div>
    <div class="tile warn"><span>Warnings</span><b>${s.warn}</b></div>
    <div class="tile pass"><span>Passing</span><b>${s.pass}</b></div>
  </div>
  ${groups || '<p>Every old URL reaches its canonical destination. 🎉</p>'}
  ${
    passing.length
      ? `<details><summary>${passing.length} passing</summary>${passing
          .map((r) => `<article><header><code>${h(show(r.url))}</code></header>${route(r, show)}</article>`)
          .join('')}</details>`
      : ''
  }
  <footer>Generated by seo-migration-lab ${h(report.version)}</footer>
</main>
</body>
</html>
`;
}
