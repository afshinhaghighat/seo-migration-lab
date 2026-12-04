import type { GraphEdge, GraphNode, RequestGraph, UrlResult } from './types.js';

/** Rotate a cycle so it starts at its smallest URL, giving one canonical form per loop. */
function canonicalCycle(cycle: string[]): string {
  let best = 0;
  for (let i = 1; i < cycle.length; i++) if (cycle[i]! < cycle[best]!) best = i;
  return [...cycle.slice(best), ...cycle.slice(0, best)].join('\n');
}

/** Merge every trace into one graph of observed requests. */
export function buildGraph(results: UrlResult[]): RequestGraph {
  const nodes = new Map<string, GraphNode>();
  const edges = new Map<string, GraphEdge>();
  const cycles = new Map<string, string[]>();

  const node = (url: string): GraphNode => {
    let n = nodes.get(url);
    if (!n) {
      n = { url, status: 0, inventory: false, terminal: false };
      nodes.set(url, n);
    }
    return n;
  };

  for (const r of results) {
    node(r.url).inventory = true;
    for (const hop of r.hops) {
      const n = node(hop.url);
      if (hop.status) n.status = hop.status;
      if (hop.kind === 'redirect' && hop.location) {
        node(hop.location);
        const key = `${hop.url}\n${hop.location}`;
        if (!edges.has(key)) edges.set(key, { from: hop.url, to: hop.location, status: hop.status });
      }
    }
    const last = r.hops[r.hops.length - 1];
    if (last && last.kind !== 'redirect' && !r.cycle) node(last.url).terminal = true;
    if (r.cycle) {
      const key = canonicalCycle(r.cycle);
      if (!cycles.has(key)) cycles.set(key, key.split('\n'));
    }
  }

  return { nodes: [...nodes.values()], edges: [...edges.values()], cycles: [...cycles.values()] };
}

/** All nodes reachable from `url` following redirect edges (inclusive). */
export function reachable(graph: RequestGraph, url: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  let current: string | undefined = url;
  while (current && !seen.has(current)) {
    seen.add(current);
    out.push(current);
    current = graph.edges.find((e) => e.from === current)?.to;
  }
  return out;
}
