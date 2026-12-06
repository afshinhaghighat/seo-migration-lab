import {
  createFixtureTransport,
  displayUrl,
  formatReport,
  ISSUE_INFO,
  ISSUE_TYPES,
  loadRules,
  parseInventory,
  runMigrationCheck,
  type IssueCode,
  type Report,
  type ReportFormat,
  type UrlResult,
} from '../../../src/index';
import { renderGraph } from './graph';

/** Lucide chevron-down (ISC, https://lucide.dev), inlined because routes are rendered as strings. */
const CHEVRON_DOWN = '<path d="m6 9 6 6 6-6" />';
/** Lucide rotate-ccw (ISC), marks a redirect that loops back. */
const ROTATE_CCW = '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><path d="M3 3v5h5" />';

interface LabData {
  origin: string;
  basePages: Record<string, string>;
  inventoryCsv: string;
  scenarios: Record<string, { redirects: string; overlay: Record<string, string>; description: string }>;
}

const data = JSON.parse(document.getElementById('lab-data')!.textContent!) as LabData;
const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;
const $$ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => [...root.querySelectorAll(sel)] as T[];
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const rulesEl = $<HTMLTextAreaElement>('#rules');
const invEl = $<HTMLTextAreaElement>('#inventory');
const errorEl = $('#lab-error');
const listEl = $('#routes');
const chipsEl = $('#chips');
const mapEl = $('#map');
const reportEl = $('#report-out');
const descEl = $('#scenario-desc');
const editedEl = $('#edited');

let scenario = 'initial';
let report: Report | undefined;
let filter: IssueCode | 'all' | 'pass' = 'all';
let format: ReportFormat = 'text';
let runId = 0;

const show = (u: string) => displayUrl(u, data.origin);

function setScenario(name: string) {
  scenario = name;
  $$('[data-scenario]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.scenario === name)));
  rulesEl.value = data.scenarios[name]!.redirects;
  descEl.textContent = data.scenarios[name]!.description;
  editedEl.hidden = true;
  run();
}

function animateCount(el: HTMLElement, to: number) {
  const from = Number(el.textContent) || 0;
  const start = performance.now();
  const step = (t: number) => {
    const k = Math.min(1, (t - start) / 450);
    el.textContent = String(Math.round(from + (to - from) * (1 - (1 - k) ** 3)));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function stopClass(status: number, kind: string) {
  if (kind === 'error' || status >= 400 || status === 0) return 'bad';
  if (kind === 'redirect') return status === 301 || status === 308 ? 'perm' : 'temp';
  return 'ok';
}

function routeLine(r: UrlResult): string {
  const stops = r.hops
    .map((h, i) => {
      const cls = stopClass(h.status, h.kind);
      const code = h.kind === 'error' ? 'ERR' : h.kind === 'external' ? 'EXT' : String(h.status);
      return `<li class="stop ${cls}" style="--i:${i}"><span class="code">${code}</span><span class="u">${esc(show(h.url))}</span></li>`;
    })
    .join('');
  const loop = r.cycle
    ? `<li class="stop bad loopback" style="--i:${r.hops.length}"><span class="code" aria-label="Loop"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ROTATE_CCW}</svg></span><span class="u">back to ${esc(show(r.cycle[0]!))}</span></li>`
    : '';
  return `<ol class="track">${stops}${loop}</ol>`;
}

function card(r: UrlResult): string {
  const status = r.status;
  const label = { pass: 'Pass', warn: 'Warn', fail: 'Fail' }[status];
  const tags = r.issues.map((i) => `<span class="tag ${i.severity}">${ISSUE_INFO[i.code].title}</span>`).join('');
  const issues = r.issues
    .map(
      (i) => `<li class="${i.severity}"><strong>${ISSUE_INFO[i.code].title}.</strong> ${esc(i.message.replaceAll(data.origin, ''))}
      <span class="fix">${esc(ISSUE_INFO[i.code].fix)}</span></li>`,
    )
    .join('');
  const facts = r.page
    ? `<dl class="facts"><dt>Title</dt><dd>${esc(r.page.title ?? '—')}</dd><dt>Canonical</dt><dd>${esc(r.page.canonical ? show(r.page.canonical) : 'missing')}</dd><dt>Robots</dt><dd>${esc(r.page.robots ?? 'index, follow (default)')}</dd><dt>Links</dt><dd>${r.page.links.length}</dd></dl>`
    : '';
  return `<article class="route ${status}">
    <button class="route-head" aria-expanded="false">
      <span class="pill ${status}">${label}</span>
      <code class="old">${esc(show(r.url))}</code>
      <span class="lbl">${esc(r.entry.label ?? '')}</span>
      <span class="tags">${tags}</span>
      <svg class="chev" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${CHEVRON_DOWN}</svg>
    </button>
    ${routeLine(r)}
    <div class="route-body" hidden>
      <dl class="facts"><dt>Expected</dt><dd>${r.expected ? esc(r.expected === 'gone' ? 'gone (410 or 404)' : show(r.expected)) : 'any 200 with a self canonical'}</dd>
      <dt>Landed on</dt><dd>${r.finalUrl ? `${esc(show(r.finalUrl))} · ${r.finalStatus || 'external'}` : 'never settled'}</dd>
      <dt>Redirects</dt><dd>${r.redirects}</dd></dl>
      ${issues ? `<ul class="issues">${issues}</ul>` : '<p class="ok-note">Reaches its canonical destination in one permanent hop. Nothing to fix.</p>'}
      ${facts}
    </div>
  </article>`;
}

function renderChips() {
  if (!report) return;
  const s = report.summary;
  const chips = [
    `<button class="chip" data-filter="all" aria-pressed="${filter === 'all'}">All <b>${s.total}</b></button>`,
    ...ISSUE_TYPES.filter((t) => s.byCode[t.code]).map(
      (t) =>
        `<button class="chip ${t.severity}" data-filter="${t.code}" aria-pressed="${filter === t.code}">${t.title} <b>${s.byCode[t.code]}</b></button>`,
    ),
    `<button class="chip pass" data-filter="pass" aria-pressed="${filter === 'pass'}">Passing <b>${s.pass}</b></button>`,
  ];
  chipsEl.innerHTML = chips.join('');
}

function renderList() {
  if (!report) return;
  if (filter !== 'all' && filter !== 'pass' && !report.summary.byCode[filter]) filter = 'all';
  const rank = { fail: 0, warn: 1, pass: 2 } as const;
  const rows = [...report.results]
    .filter((r) => (filter === 'all' ? true : filter === 'pass' ? r.status === 'pass' : r.issues.some((i) => i.code === filter)))
    .sort((a, b) => rank[a.status] - rank[b.status]);
  listEl.innerHTML = rows.map(card).join('') || '<p class="empty">Nothing in this group.</p>';
}

function renderReport() {
  if (!report) return;
  const text = formatReport(report, format);
  reportEl.textContent = format === 'html' ? text.slice(0, 4000) + (text.length > 4000 ? '\n…' : '') : text;
}

function render() {
  if (!report) return;
  const s = report.summary;
  animateCount($('#t-total'), s.total);
  animateCount($('#t-fail'), s.fail);
  animateCount($('#t-warn'), s.warn);
  animateCount($('#t-pass'), s.pass);
  $('#verdict').className = `verdict ${s.fail ? 'fail' : s.warn ? 'warn' : 'pass'}`;
  $('#verdict').textContent = s.fail
    ? `${s.fail} of ${s.total} old URLs lose their entry path.`
    : s.warn
      ? `Every URL lands, with ${s.warn} warning${s.warn === 1 ? '' : 's'} to tidy up.`
      : 'Every old URL reaches its canonical destination.';
  renderChips();
  renderList();
  mapEl.innerHTML = renderGraph(report);
  $('#cycles').innerHTML = report.graph.cycles.length
    ? report.graph.cycles.map((c) => `<span class="pill fail">Loop</span> <code>${[...c, c[0]!].map((u) => esc(show(u))).join(' → ')}</code>`).join('<br>')
    : '<span class="pill pass">No loops</span> Every chain ends on a final answer.';
  renderReport();
}

async function run() {
  const id = ++runId;
  errorEl.hidden = true;
  let rules;
  let entries;
  try {
    rules = loadRules(rulesEl.value);
  } catch (err) {
    errorEl.textContent = `_redirects: ${(err as Error).message}`;
    errorEl.hidden = false;
    return;
  }
  try {
    entries = parseInventory(invEl.value);
  } catch (err) {
    errorEl.textContent = `Inventory: ${(err as Error).message}`;
    errorEl.hidden = false;
    return;
  }
  const pages = { ...data.basePages, ...data.scenarios[scenario]!.overlay };
  $('#lab').classList.add('running');
  const next = await runMigrationCheck(entries, {
    base: data.origin,
    transport: createFixtureTransport({ origin: data.origin, pages, redirects: rules }),
    maxRedirects: Number($<HTMLSelectElement>('#opt-chain').value),
    trailingSlash: $<HTMLSelectElement>('#opt-slash').value as 'ignore' | 'strict',
    checkLinks: $<HTMLInputElement>('#opt-links').checked,
    target: `fixture acme-outdoors (${scenario}${editedEl.hidden ? '' : ', edited'})`,
  });
  if (id !== runId) return;
  report = next;
  $('#lab').classList.remove('running');
  render();
}

let timer: number | undefined;
const debounced = () => {
  clearTimeout(timer);
  timer = window.setTimeout(run, 280);
};

$$('[data-scenario]').forEach((b) => b.addEventListener('click', () => setScenario(b.dataset.scenario!)));
rulesEl.addEventListener('input', () => {
  editedEl.hidden = rulesEl.value === data.scenarios[scenario]!.redirects;
  debounced();
});
invEl.addEventListener('input', debounced);
$('#reset').addEventListener('click', () => {
  invEl.value = data.inventoryCsv;
  setScenario(scenario);
});
$$('#opt-chain, #opt-slash, #opt-links').forEach((el) => el.addEventListener('change', run));
$('#run').addEventListener('click', run);

chipsEl.addEventListener('click', (e) => {
  const chip = (e.target as HTMLElement).closest<HTMLElement>('[data-filter]');
  if (!chip) return;
  filter = chip.dataset.filter as typeof filter;
  renderChips();
  renderList();
});

listEl.addEventListener('click', (e) => {
  const head = (e.target as HTMLElement).closest<HTMLButtonElement>('.route-head');
  if (!head) return;
  const body = head.parentElement!.querySelector<HTMLElement>('.route-body')!;
  const open = head.getAttribute('aria-expanded') === 'true';
  head.setAttribute('aria-expanded', String(!open));
  body.hidden = open;
});

$$('[data-tab]').forEach((tab) =>
  tab.addEventListener('click', () => {
    $$('[data-tab]').forEach((t) => t.setAttribute('aria-selected', String(t === tab)));
    $$('[data-panel]').forEach((p) => (p.hidden = p.dataset.panel !== tab.dataset.tab));
  }),
);

$$('[data-format]').forEach((b) =>
  b.addEventListener('click', () => {
    format = b.dataset.format as ReportFormat;
    $$('[data-format]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    renderReport();
  }),
);

$('#download').addEventListener('click', () => {
  if (!report) return;
  const ext = { text: 'txt', json: 'json', markdown: 'md', html: 'html' }[format];
  const type = { text: 'text/plain', json: 'application/json', markdown: 'text/markdown', html: 'text/html' }[format];
  const url = URL.createObjectURL(new Blob([formatReport(report, format)], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `migration-report.${ext}` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

$('#copy').addEventListener('click', async () => {
  if (!report) return;
  try {
    await navigator.clipboard.writeText(formatReport(report, format));
    $('#copy').textContent = 'Copied';
  } catch {
    $('#copy').textContent = 'Copy failed';
  }
  setTimeout(() => ($('#copy').textContent = 'Copy'), 1400);
});

// Quick-fix buttons in the "try it" hints insert a rule and re-run.
$$('[data-fix]').forEach((b) =>
  b.addEventListener('click', () => {
    const rule = b.dataset.fix!;
    if (b.hasAttribute('data-prepend')) {
      // First match wins, so a correcting rule has to go above the broken one.
      const lines = rulesEl.value.split('\n');
      const at = lines.findIndex((l) => l.trim() && !l.trim().startsWith('#'));
      lines.splice(at < 0 ? lines.length : at, 0, rule);
      rulesEl.value = lines.join('\n');
    } else {
      rulesEl.value = rulesEl.value.trimEnd() + '\n' + rule + '\n';
    }
    editedEl.hidden = false;
    run();
    $('#lab').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }),
);

invEl.value = data.inventoryCsv;
setScenario('initial');
