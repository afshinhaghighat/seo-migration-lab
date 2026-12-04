#!/usr/bin/env node
// Seeds fixtures/acme-outdoors: an old site tree, the new site, a migration inventory
// and two redirect scenarios ("initial" with realistic launch-day bugs, "repaired").
// Run: node scripts/seed-fixture.mjs
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'acme-outdoors');
const ORIGIN = 'https://www.acme-outdoors.com';

const page = ({ title, path, canonical = path, robots, body = '', links = [] }) => `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${title} · Acme Outdoors</title>
${canonical === null ? '' : `  <link rel="canonical" href="${canonical.startsWith('http') ? canonical : ORIGIN + canonical}">\n`}${robots ? `  <meta name="robots" content="${robots}">\n` : ''}</head>
<body>
  <header><a href="/">Acme Outdoors</a> · <a href="/gear">Gear</a> · <a href="/journal/packing-list">Journal</a> · <a href="/help">Help</a></header>
  <main>
    <h1>${title}</h1>
    ${body}
${links.map(([href, text]) => `    <p><a href="${href}">${text}</a></p>`).join('\n')}
  </main>
</body>
</html>
`;

const oldPage = (title, body = '') => `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>${title} | Acme Outdoors Shop</title></head>
<body><table width="100%"><tr><td><a href="/index.html">Home</a> | <a href="/shop/tents/">Tents</a> | <a href="/blog/2019/packing-list/">Blog</a></td></tr></table>
<h1>${title}</h1>${body}</body>
</html>
`;

const files = {};
const put = (path, content) => (files[path] = content);

// ── Old site (what is live before the relaunch) ────────────────────────────────
const old = {
  'index.html': 'Acme Outdoors Shop',
  'shop/tents/index.html': 'Tents',
  'shop/tents/alpine-2p.html': 'Alpine 2P Tent',
  'shop/tents/alpine-3p.html': 'Alpine 3P Tent',
  'shop/packs/summit-30.html': 'Summit 30 Pack',
  'shop/stoves/ember.html': 'Ember Stove',
  'shop/sleeping/down-quilt.html': 'Down Quilt',
  'blog/2019/packing-list/index.html': 'The Only Packing List You Need',
  'blog/2021/trail-mix/index.html': 'Trail Mix, Ranked',
  'stories/basecamp.html': 'A Week at Basecamp',
  'about-us.html': 'About Us',
  'contact.html': 'Contact',
  'press.html': 'Press',
  'faq.html': 'FAQ',
  'size-guide.html': 'Size Guide',
  'sale.html': 'Winter Sale',
};
for (const [path, title] of Object.entries(old)) put(`old-site/${path}`, oldPage(title));

// ── New site ───────────────────────────────────────────────────────────────────
const site = (path, opts) => put(`site/${path === '/' ? '' : path.slice(1) + '/'}index.html`, page({ path, ...opts }));
site('/', { title: 'Gear for long days outside', links: [['/gear/tents', 'Tents'], ['/journal/packing-list', 'Packing list']] });
site('/gear', { title: 'All gear', links: [['/gear/tents', 'Tents'], ['/gear/packs/summit-30', 'Summit 30'], ['/gear/sleeping', 'Sleeping']] });
site('/gear/tents', { title: 'Tents', links: [['/gear/tents/alpine-2p', 'Alpine 2P']] });
site('/gear/tents/alpine-2p', { title: 'Alpine 2P Tent', links: [['/gear/tents', 'All tents']] });
site('/gear/packs/summit-30', { title: 'Summit 30 Pack' });
site('/gear/stoves/ember', { title: 'Ember Stove' });
site('/gear/sleeping', { title: 'Sleeping', links: [['/gear/sleeping/down-quilt', 'Down quilt']] });
// Bug: links to a liner page that was never migrated.
site('/gear/sleeping/down-quilt', { title: 'Down Quilt', links: [['/gear/sleeping/liner', 'Pair it with a liner']] });
site('/journal/packing-list', { title: 'The Only Packing List You Need' });
// Bug: CMS import kept the old canonical URL.
site('/journal/trail-mix', { title: 'Trail Mix, Ranked', canonical: `${ORIGIN}/blog/2021/trail-mix/` });
// Bug: staging noindex shipped to production.
site('/journal/basecamp', { title: 'A Week at Basecamp', robots: 'noindex, nofollow' });
site('/company/about', { title: 'About Acme Outdoors' });
site('/company/contact', { title: 'Contact us' });
site('/company/press', { title: 'Press kit' });
// Bug: template forgot the canonical tag.
site('/help', { title: 'Help centre', canonical: null, links: [['/help/size-guide', 'Size guide']] });
site('/help/size-guide', { title: 'Size guide' });
site('/offers', { title: 'Offers' });
put('site/404.html', page({ title: 'Page not found', path: '/404', canonical: null, robots: 'noindex' }));

// ── Repaired overlay: only the files that change ──────────────────────────────
const fixed = (path, opts) => put(`scenarios/repaired/site/${path.slice(1)}/index.html`, page({ path, ...opts }));
fixed('/gear/sleeping/down-quilt', { title: 'Down Quilt', links: [['/gear/sleeping', 'More sleeping gear']] });
fixed('/journal/trail-mix', { title: 'Trail Mix, Ranked' });
fixed('/journal/basecamp', { title: 'A Week at Basecamp' });
fixed('/help', { title: 'Help centre', links: [['/help/size-guide', 'Size guide']] });

// ── Inventory and redirect maps ───────────────────────────────────────────────
put('migration.csv', `old,expected,label,priority
/,/,Home,high
/shop/tents/,/gear/tents,Tents category,high
/shop/tents/alpine-2p.html,/gear/tents/alpine-2p,Alpine 2P tent,high
/shop/tents/alpine-3p.html,gone,Alpine 3P (discontinued),low
/shop/packs/summit-30.html,/gear/packs/summit-30,Summit 30 pack,high
/shop/stoves/ember.html,/gear/stoves/ember,Ember stove,normal
/shop/sleeping/down-quilt.html,/gear/sleeping/down-quilt,Down quilt,normal
/blog/2019/packing-list/,/journal/packing-list,Packing list post,high
/blog/2021/trail-mix/,/journal/trail-mix,Trail mix post,normal
/stories/basecamp.html,/journal/basecamp,Basecamp story,normal
/about-us.html,/company/about,About page,normal
/contact.html,/company/contact,Contact page,normal
/press.html,/company/press,Press page,low
/faq.html,/help,FAQ,normal
/size-guide.html,/help/size-guide,Size guide,high
/sale.html,/offers,Winter sale,high
`);

put('scenarios/initial/_redirects', `# Acme Outdoors relaunch: first draft of the redirect map (launch day)
/shop/tents/                    /gear/tents                 301
/shop/tents/alpine-2p.html      /gear/tents/alpine-2p       301
/shop/tents/alpine-3p.html      /gear/tents                 410
/shop/packs/summit-30.html      /gear/pack/summit-30        301
/shop/stoves/*                  /gear                       301
/shop/sleeping/down-quilt.html  /gear/sleeping/down-quilt   301
/blog/:year/:slug               /journal/:slug              301
/stories/basecamp.html          /journal/basecamp           301
/about-us.html                  /about-us                   301
/about-us                       /about                      301
/about                          /company/about              301
/contact.html                   /company/contact            302
/press.html                     /company/press              301
/faq.html                       /help                       301
/sale.html                      /deals                      301
/deals                          /offers/winter              301
/offers/winter                  /deals                      302
`);

put('scenarios/repaired/_redirects', `# Acme Outdoors relaunch: repaired redirect map
/shop/tents/                    /gear/tents                 301
/shop/tents/alpine-2p.html      /gear/tents/alpine-2p       301
/shop/tents/alpine-3p.html      /gear/tents                 410
/shop/packs/summit-30.html      /gear/packs/summit-30       301
/shop/stoves/ember.html         /gear/stoves/ember          301
/shop/stoves/*                  /gear                       301
/shop/sleeping/down-quilt.html  /gear/sleeping/down-quilt   301
/blog/:year/:slug               /journal/:slug              301
/stories/basecamp.html          /journal/basecamp           301
/about-us.html                  /company/about              301
/about-us                       /company/about              301
/about                          /company/about              301
/contact.html                   /company/contact            301
/press.html                     /company/press              301
/faq.html                       /help                       301
/size-guide.html                /help/size-guide            301
/sale.html                      /offers                     301
/deals                          /offers                     301
/offers/winter                  /offers                     301
`);

put('fixture.json', JSON.stringify({
  name: 'acme-outdoors',
  origin: ORIGIN,
  description: 'An outdoor-gear shop moving from /shop/*.html and a WordPress blog to a new /gear and /journal structure.',
  scenarios: {
    initial: 'Launch-day redirect map: a typo, a loop, a chain, a 302, a missing rule, plus page-level canonical and noindex bugs.',
    repaired: 'The same relaunch after fixing every finding from the initial report.',
  },
}, null, 2) + '\n');

await rm(root, { recursive: true, force: true });
for (const [path, content] of Object.entries(files)) {
  const full = join(root, path);
  await mkdir(dirname(full), { recursive: true });
  await writeFile(full, content);
}
console.log(`Seeded ${Object.keys(files).length} files in ${root}`);
