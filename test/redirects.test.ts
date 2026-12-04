import { describe, expect, it } from 'vitest';
import { findRule, formatRedirects, loadRules, matchRule, parseRedirects, RedirectParseError } from '../src/redirects.js';

describe('parseRedirects', () => {
  it('parses rules, default status, force flag and comments', () => {
    const rules = parseRedirects(`
# comment
/old      /new
/temp     /elsewhere   302   # trailing comment
/forced   /x           301!
`);
    expect(rules).toEqual([
      { from: '/old', to: '/new', status: 301, force: false, line: 3 },
      { from: '/temp', to: '/elsewhere', status: 302, force: false, line: 4 },
      { from: '/forced', to: '/x', status: 301, force: true, line: 5 },
    ]);
  });

  it('reports the line of a malformed rule', () => {
    expect(() => parseRedirects('/ok /fine\n/only-one')).toThrowError(/Line 2/);
    expect(() => parseRedirects('/a /b 3O1')).toThrowError(RedirectParseError);
    expect(() => parseRedirects('a /b')).toThrowError(/must start with/);
  });

  it('round-trips through formatRedirects', () => {
    const rules = parseRedirects('/a /b 301\n/c/* /d/:splat 302!');
    expect(parseRedirects(formatRedirects(rules)).map(({ line, ...r }) => r)).toEqual(rules.map(({ line, ...r }) => r));
  });
});

describe('loadRules', () => {
  it('accepts JSON arrays', () => {
    expect(loadRules('[{"from":"/a","to":"/b"},{"from":"/c","to":"/d","status":308}]')).toMatchObject([
      { from: '/a', to: '/b', status: 301 },
      { from: '/c', to: '/d', status: 308 },
    ]);
    expect(() => loadRules('[{"from":"/a"}]')).toThrowError(RedirectParseError);
  });
});

describe('matchRule', () => {
  const [placeholder, splat, exact] = parseRedirects('/blog/:year/:slug /journal/:slug\n/docs/* /handbook/:splat\n/about /company');

  it('fills named placeholders', () => {
    expect(matchRule(placeholder!, '/blog/2021/trail-mix/')?.target).toBe('/journal/trail-mix');
    expect(matchRule(placeholder!, '/blog/2021')).toBeNull();
    expect(matchRule(placeholder!, '/blog/2021/a/b')).toBeNull();
  });

  it('captures the rest of the path as :splat', () => {
    expect(matchRule(splat!, '/docs/a/b/c')?.target).toBe('/handbook/a/b/c');
    expect(matchRule(splat!, '/docs')?.target).toBe('/handbook/');
  });

  it('ignores trailing slashes', () => {
    expect(matchRule(exact!, '/about/')?.target).toBe('/company');
    expect(matchRule(exact!, '/about-us')).toBeNull();
  });

  it('first matching rule wins', () => {
    const rules = parseRedirects('/a/special /x\n/a/* /y');
    expect(findRule(rules, '/a/special')?.target).toBe('/x');
    expect(findRule(rules, '/a/other')?.target).toBe('/y');
    expect(findRule(rules, '/zzz')).toBeNull();
  });

  it('keeps absolute targets intact', () => {
    const [rule] = parseRedirects('/shop/* https://store.example.com/:splat');
    expect(matchRule(rule!, '/shop/tents')?.target).toBe('https://store.example.com/tents');
  });
});
