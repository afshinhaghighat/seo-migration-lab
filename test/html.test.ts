import { describe, expect, it } from 'vitest';
import { hasNoindex, inspectHtml } from '../src/html.js';

describe('inspectHtml', () => {
  it('extracts canonical, robots, title and unique links', () => {
    const facts = inspectHtml(`<html><head><title> Hi </title>
      <link rel="Canonical" href=" /x ">
      <meta name="ROBOTS" content="noindex"></head>
      <body><a href="/a">1</a><a href="/a">2</a><a href="mailto:x@y">m</a><a href="#top">t</a><a href="b">b</a></body></html>`);
    expect(facts).toEqual({ canonical: '/x', robots: 'noindex', title: 'Hi', links: ['/a', 'b'] });
  });

  it('handles pages without the tags', () => {
    expect(inspectHtml('<p>bare</p>')).toEqual({ canonical: undefined, robots: undefined, title: undefined, links: [] });
  });
});

describe('hasNoindex', () => {
  it('detects noindex and none in meta or header values', () => {
    expect(hasNoindex('noindex, follow')).toBe(true);
    expect(hasNoindex(undefined, 'googlebot: noindex')).toBe(true);
    expect(hasNoindex('none')).toBe(true);
    expect(hasNoindex('index, follow', undefined)).toBe(false);
    expect(hasNoindex('max-snippet:-1')).toBe(false);
  });
});
