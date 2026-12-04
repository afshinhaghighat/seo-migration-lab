import { describe, expect, it } from 'vitest';
import { displayUrl, resolveUrl, sameUrl, urlKey } from '../src/url.js';
import { VERSION } from '../src/version.js';
import pkg from '../package.json' with { type: 'json' };

describe('url helpers', () => {
  const ctx = { base: 'https://staging.example.com', aliases: ['https://www.example.com'] };

  it('resolves paths and maps alias origins onto the base', () => {
    expect(resolveUrl('/a#frag', ctx)).toBe('https://staging.example.com/a');
    expect(resolveUrl('https://www.example.com/b?x=1', ctx)).toBe('https://staging.example.com/b?x=1');
    expect(resolveUrl('https://other.example.com/c', ctx)).toBe('https://other.example.com/c');
    expect(resolveUrl('d', ctx, 'https://staging.example.com/dir/page')).toBe('https://staging.example.com/dir/d');
  });

  it('compares with or without trailing slashes', () => {
    expect(sameUrl('https://X.test/a/', 'https://x.test/a')).toBe(true);
    expect(sameUrl('https://x.test/a/', 'https://x.test/a', 'strict')).toBe(false);
    expect(urlKey('https://x.test:443/')).toBe('https://x.test/');
  });

  it('shows same-origin URLs as paths', () => {
    expect(displayUrl('https://x.test/a?b=1', 'https://x.test')).toBe('/a?b=1');
    expect(displayUrl('https://y.test/a', 'https://x.test')).toBe('https://y.test/a');
  });

  it('keeps VERSION in sync with package.json', () => {
    expect(VERSION).toBe(pkg.version);
  });
});
