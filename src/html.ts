import { load } from 'cheerio/slim';
import type { PageFacts } from './types.js';

/**
 * Pull the SEO-relevant facts out of an HTML document:
 * canonical link, robots directives, title and every `<a href>`.
 */
export function inspectHtml(html: string): PageFacts {
  const $ = load(html);
  const canonical = $('link[rel~="canonical" i]').first().attr('href')?.trim() || undefined;
  const robots =
    $('meta[name="robots" i]')
      .map((_, el) => $(el).attr('content') ?? '')
      .get()
      .filter(Boolean)
      .join(', ') || undefined;
  const title = $('title').first().text().trim() || undefined;
  const links = $('a[href]')
    .map((_, el) => $(el).attr('href')!.trim())
    .get()
    .filter((href) => href && !/^(mailto:|tel:|javascript:|#)/i.test(href));
  return { canonical, robots, title, links: [...new Set(links)] };
}

/** True when a robots meta value or X-Robots-Tag header contains `noindex` (or `none`). */
export function hasNoindex(...values: Array<string | undefined>): boolean {
  return values.some((v) => v !== undefined && /(^|[\s,:])(noindex|none)($|[\s,])/i.test(v));
}
