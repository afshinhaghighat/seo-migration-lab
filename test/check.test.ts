import { describe, expect, it, vi } from 'vitest';
import { exitCodeFor, runMigrationCheck, traceUrl } from '../src/check.js';
import type { Transport, TransportResponse } from '../src/types.js';
import { html, ORIGIN, selfPage, transportFor } from './helpers.js';

const run = (entries: Parameters<typeof runMigrationCheck>[0], transport: Transport, extra = {}) =>
  runMigrationCheck(entries, { base: ORIGIN, transport, ...extra });

describe('traceUrl', () => {
  it('stops at the first repeated URL and returns the cycle', async () => {
    const t = transportFor({}, '/a /b\n/b /c\n/c /b');
    const trace = await traceUrl(`${ORIGIN}/a`, t, { base: ORIGIN, maxHops: 10 });
    expect(trace.cycle).toEqual([`${ORIGIN}/b`, `${ORIGIN}/c`]);
    expect(trace.hops).toHaveLength(3);
  });

  it('detects a URL redirecting to itself', async () => {
    const t = transportFor({}, '/self /self');
    const trace = await traceUrl(`${ORIGIN}/self`, t, { base: ORIGIN, maxHops: 10 });
    expect(trace.cycle).toEqual([`${ORIGIN}/self`]);
  });

  it('gives up on endless unique redirects after maxHops', async () => {
    const endless: Transport = {
      async request(url) {
        const n = Number(new URL(url).pathname.slice(1)) || 0;
        return { status: 301, headers: { location: `/${n + 1}` } };
      },
    };
    const trace = await traceUrl(`${ORIGIN}/0`, endless, { base: ORIGIN, maxHops: 5 });
    expect(trace.tooManyHops).toBe(true);
    expect(trace.hops).toHaveLength(5);
  });

  it('does not mistake a trailing-slash redirect for a loop', async () => {
    const t = transportFor({ 'a/index.html': selfPage('/a/') }, '/a-old /a/');
    const trace = await traceUrl(`${ORIGIN}/a-old`, t, { base: ORIGIN, maxHops: 10, trailingSlash: 'ignore' });
    expect(trace.cycle).toBeUndefined();
    expect(trace.final?.status).toBe(200);
  });
});

describe('runMigrationCheck', () => {
  const pages = {
    'new/index.html': selfPage('/new'),
    'general/index.html': selfPage('/general'),
    'stale/index.html': html({ canonical: `${ORIGIN}/old-canonical` }),
    'hidden/index.html': selfPage('/hidden', { robots: 'noindex' }),
    'bare/index.html': html(),
    'linker/index.html': selfPage('/linker', { links: ['/new', '/nope', 'https://elsewhere.test/x', '/loop-a'] }),
  };
  const rules = `
/ok          /new        301
/typo        /neww       301
/generic     /general    301
/stale-old   /stale      301
/hidden-old  /hidden     301
/bare-old    /bare       301
/temp        /new        302
/c1          /c2         301
/c2          /c3         308
/c3          /new        301
/loop-a      /loop-b     301
/loop-b      /loop-a     301
/retired     /x          410
/external    https://elsewhere.test/page 301
/linker-old  /linker     301
`;
  const t = transportFor(pages, rules);

  it('classifies every failure type', async () => {
    const report = await run(
      [
        { old: '/ok', expected: '/new' },
        { old: '/typo', expected: '/new' },
        { old: '/nothing', expected: '/new' },
        { old: '/generic', expected: '/new' },
        { old: '/stale-old', expected: '/stale' },
        { old: '/hidden-old', expected: '/hidden' },
        { old: '/bare-old', expected: '/bare' },
        { old: '/temp', expected: '/new' },
        { old: '/c1', expected: '/new' },
        { old: '/loop-a', expected: '/new' },
        { old: '/retired', expected: 'gone' },
        { old: '/ok', expected: 'gone' },
        { old: '/external', expected: 'https://elsewhere.test/page' },
      ],
      t,
    );
    const codes = report.results.map((r) => [r.entry.old, r.status, r.issues.map((i) => i.code)]);
    expect(codes).toEqual([
      ['/ok', 'pass', []],
      ['/typo', 'fail', ['broken-redirect']],
      ['/nothing', 'fail', ['missing-redirect']],
      ['/generic', 'fail', ['wrong-target']],
      ['/stale-old', 'fail', ['canonical-mismatch']],
      ['/hidden-old', 'fail', ['noindex']],
      ['/bare-old', 'warn', ['missing-canonical']],
      ['/temp', 'warn', ['temporary-redirect']],
      ['/c1', 'warn', ['redirect-chain']],
      ['/loop-a', 'fail', ['redirect-loop']],
      ['/retired', 'pass', []],
      ['/ok', 'fail', ['unexpected-status']],
      ['/external', 'pass', []],
    ]);
    expect(report.summary).toMatchObject({ total: 13, pass: 3, warn: 3, fail: 7 });
    expect(report.summary.byCode['redirect-loop']).toBe(1);
    expect(exitCodeFor(report)).toBe(1);
  });

  it('names the URLs in a redirect cycle and lists it once in the graph', async () => {
    const report = await run([{ old: '/loop-a' }, { old: '/loop-b' }], t);
    expect(report.results[0]!.cycle).toEqual([`${ORIGIN}/loop-a`, `${ORIGIN}/loop-b`]);
    expect(report.results[0]!.issues[0]!.urls).toEqual([`${ORIGIN}/loop-a`, `${ORIGIN}/loop-b`]);
    expect(report.graph.cycles).toEqual([[`${ORIGIN}/loop-a`, `${ORIGIN}/loop-b`]]);
  });

  it('keeps going after a loop and still checks later URLs', async () => {
    const report = await run([{ old: '/loop-a' }, { old: '/ok', expected: '/new' }], t, { concurrency: 1 });
    expect(report.results.map((r) => r.status)).toEqual(['fail', 'pass']);
  });

  it('respects maxRedirects and trailing-slash strictness', async () => {
    const chain = await run([{ old: '/c1', expected: '/new' }], t, { maxRedirects: 3 });
    expect(chain.results[0]!.status).toBe('pass');
    const strict = await run([{ old: '/ok', expected: '/new/' }], t, { trailingSlash: 'strict' });
    expect(strict.results[0]!.issues.map((i) => i.code)).toContain('wrong-target');
  });

  it('passes a 200 page with a self canonical when there is no expected target', async () => {
    const report = await run([{ old: '/ok' }, { old: '/stale-old' }], t);
    expect(report.results[0]!.status).toBe('pass');
    expect(report.results[1]!.issues[0]).toMatchObject({ code: 'canonical-mismatch', severity: 'warning' });
  });

  it('reports X-Robots-Tag noindex headers', async () => {
    const transport: Transport = {
      async request() {
        return { status: 200, headers: { 'content-type': 'text/html', 'x-robots-tag': 'noindex' }, body: selfPage('/') };
      },
    };
    const report = await run([{ old: '/' }], transport);
    expect(report.results[0]!.issues.map((i) => i.code)).toEqual(['noindex']);
  });

  it('turns transport errors into network-error results', async () => {
    const transport: Transport = {
      async request() {
        throw new Error('ECONNREFUSED');
      },
    };
    const report = await run([{ old: '/' }], transport);
    expect(report.results[0]!.issues[0]).toMatchObject({ code: 'network-error', message: 'Request failed: ECONNREFUSED' });
  });

  it('maps alias origins in inventory, Location headers and canonicals', async () => {
    const staging = 'https://staging.example.test';
    const transport: Transport = {
      async request(url): Promise<TransportResponse> {
        if (new URL(url).pathname === '/old') return { status: 301, headers: { location: `${ORIGIN}/new` } };
        return { status: 200, headers: { 'content-type': 'text/html' }, body: selfPage('/new') };
      },
    };
    const report = await runMigrationCheck([{ old: `${ORIGIN}/old`, expected: `${ORIGIN}/new` }], {
      base: staging,
      aliases: [ORIGIN],
      transport,
    });
    expect(report.results[0]).toMatchObject({ url: `${staging}/old`, finalUrl: `${staging}/new`, status: 'pass' });
  });

  it('checks internal links on destination pages when asked', async () => {
    const report = await run([{ old: '/linker-old', expected: '/linker' }], t, { checkLinks: true });
    expect(report.links.map((l) => [l.url.replace(ORIGIN, ''), l.ok])).toEqual([
      ['/loop-a', false],
      ['/new', true],
      ['/nope', false],
    ]);
    expect(report.results[0]!.issues[0]).toMatchObject({ code: 'broken-link', severity: 'warning' });
    expect(report.results[0]!.status).toBe('warn');
    expect(exitCodeFor(report)).toBe(0);
    expect(exitCodeFor(report, true)).toBe(1);
  });

  it('requests each URL once and reports progress', async () => {
    const spy = vi.fn(t.request);
    const onResult = vi.fn();
    await run([{ old: '/ok' }, { old: '/ok' }, { old: '/temp' }], { request: spy }, { onResult, concurrency: 1 });
    expect(spy.mock.calls.map((c) => c[0].replace(ORIGIN, ''))).toEqual(['/ok', '/new', '/temp', '/new']);
    expect(onResult).toHaveBeenCalledTimes(3);
    expect(onResult.mock.calls[2]![1]).toBe(3);
  });

  it('sorts results by priority', async () => {
    const report = await run([{ old: '/a', priority: 'low' }, { old: '/b' }, { old: '/c', priority: 'high' }], t);
    expect(report.results.map((r) => r.entry.old)).toEqual(['/c', '/b', '/a']);
  });
});
