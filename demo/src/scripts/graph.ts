import type { Report } from '../../../src/index';
import { displayUrl } from '../../../src/index';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Lay the request graph out in columns by redirect depth and draw it as a transit map. */
export function renderGraph(report: Report): string {
  const { nodes, edges, cycles } = report.graph;
  const show = (u: string) => displayUrl(u, report.base);
  const out = new Map<string, string[]>();
  for (const e of edges) out.set(e.from, [...(out.get(e.from) ?? []), e.to]);

  const depth = new Map<string, number>();
  const queue: string[] = [];
  for (const n of nodes) if (n.inventory) {
    depth.set(n.url, 0);
    queue.push(n.url);
  }
  while (queue.length) {
    const u = queue.shift()!;
    for (const v of out.get(u) ?? []) {
      if (!depth.has(v)) {
        depth.set(v, depth.get(u)! + 1);
        queue.push(v);
      }
    }
  }
  for (const n of nodes) if (!depth.has(n.url)) depth.set(n.url, 0);

  const columns: string[][] = [];
  // Order inventory nodes like the report, then others by first appearance.
  const order = [...report.results.map((r) => r.url), ...nodes.map((n) => n.url)];
  const seen = new Set<string>();
  for (const url of order) {
    if (seen.has(url) || !depth.has(url)) continue;
    seen.add(url);
    const d = depth.get(url)!;
    (columns[d] ??= []).push(url);
  }

  // Order each later column by the rows of its predecessors to keep lines from crossing.
  const preds = new Map<string, string[]>();
  for (const e of edges) preds.set(e.to, [...(preds.get(e.to) ?? []), e.from]);
  for (let ci = 1; ci < columns.length; ci++) {
    const prevRow = new Map((columns[ci - 1] ?? []).map((u, i) => [u, i]));
    const score = (u: string) => {
      const rows = (preds.get(u) ?? []).map((p) => prevRow.get(p)).filter((r): r is number => r !== undefined);
      return rows.length ? Math.min(...rows) : Number.MAX_SAFE_INTEGER;
    };
    columns[ci] = (columns[ci] ?? []).sort((a, b) => score(a) - score(b));
  }

  const colW = 250;
  const rowH = 46;
  const padX = 24;
  const padY = 34;
  const maxRows = Math.max(...columns.map((c) => c.length));
  const width = padX * 2 + (columns.length - 1) * colW + 200;
  const height = padY * 2 + (maxRows - 1) * rowH + 10;
  const pos = new Map<string, { x: number; y: number }>();
  columns.forEach((col, ci) => {
    const offset = ((maxRows - col.length) * rowH) / 2;
    col.forEach((url, ri) => pos.set(url, { x: padX + ci * colW, y: padY + offset + ri * rowH }));
  });

  const inCycle = new Set<string>();
  for (const c of cycles) for (let i = 0; i < c.length; i++) inCycle.add(`${c[i]}\n${c[(i + 1) % c.length]}`);

  const nodeInfo = new Map(nodes.map((n) => [n.url, n]));
  const colour = (url: string) => {
    const n = nodeInfo.get(url)!;
    if (n.status === 410) return 'var(--muted)';
    if (n.status >= 400 || n.status === 0) return 'var(--red)';
    if (n.status >= 300) return n.status === 301 || n.status === 308 ? 'var(--blue)' : 'var(--amber)';
    return 'var(--green)';
  };

  const paths = edges
    .map((e) => {
      const a = pos.get(e.from)!;
      const b = pos.get(e.to)!;
      const loop = inCycle.has(`${e.from}\n${e.to}`);
      const stroke = loop ? 'var(--red)' : e.status === 301 || e.status === 308 ? 'var(--blue)' : 'var(--amber)';
      let d: string;
      if (b.x > a.x) {
        const mx = (a.x + b.x) / 2;
        d = `M${a.x} ${a.y} C${mx} ${a.y}, ${mx} ${b.y}, ${b.x} ${b.y}`;
      } else {
        // Back edge (part of a loop): arc below the nodes.
        const dip = Math.max(a.y, b.y) + 38;
        d = `M${a.x} ${a.y} C${a.x + 60} ${dip}, ${b.x - 60} ${dip}, ${b.x} ${b.y}`;
      }
      return `<path d="${d}" stroke="${stroke}" class="edge${loop ? ' loop' : ''}"><title>${e.status}: ${esc(show(e.from))} → ${esc(show(e.to))}</title></path>`;
    })
    .join('');

  const dots = nodes
    .map((n) => {
      const p = pos.get(n.url)!;
      const c = colour(n.url);
      const label = show(n.url);
      const short = label.length > 30 ? `${label.slice(0, 29)}…` : label;
      return `<g class="node" transform="translate(${p.x} ${p.y})"><title>${esc(label)} · ${n.status || 'no answer'}</title>
        <circle r="${n.inventory ? 9 : 7}" fill="var(--card)" stroke="${c}" stroke-width="${n.terminal ? 5 : 3.5}"></circle>
        <text x="14" y="-9">${esc(short)}</text><text x="14" y="8" class="st" fill="${c}">${n.status || '—'}</text></g>`;
    })
    .join('');

  return `<svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="Redirect graph with ${nodes.length} URLs and ${edges.length} redirects">${paths}${dots}</svg>`;
}
