#!/usr/bin/env node
// Regenerates the README screenshots from a built demo (npm run demo:build first).
// Bump the -vN suffix when images change: GitHub caches images by URL.
import { spawn } from 'node:child_process';
import { chromium } from '@playwright/test';

const V = 'v2';
const server = spawn(process.execPath, ['scripts/serve-demo.mjs'], { stdio: 'ignore', env: { ...process.env, PORT: '4330' } });
await new Promise((r) => setTimeout(r, 600));
const base = 'http://localhost:4330/seo-migration-lab/';
const browser = await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH } : {});

async function shot(name, { theme = 'light', width = 1280, height = 820, setup, clip } = {}) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2, colorScheme: theme });
  await page.goto(base + (setup?.path ?? ''), { waitUntil: 'networkidle' });
  await page.waitForTimeout(900);
  if (setup?.run) await setup.run(page);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `docs/images/${name}-${V}.png`, clip });
  await page.close();
}

await shot('hero', {});
await shot('lab', {
  height: 900,
  setup: {
    run: async (p) => {
      await p.evaluate(() => {
        const el = document.querySelector('.lab-grid');
        window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 80, behavior: 'instant' });
      });
      await p.locator('.route-head').first().click();
    },
  },
});
await shot('graph', {
  theme: 'dark',
  height: 900,
  setup: {
    run: async (p) => {
      await p.click('[data-tab=map]');
      await p.evaluate(() => {
        const el = document.querySelector('.lab-grid');
        window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 80, behavior: 'instant' });
      });
    },
  },
});
await shot('case-study', { setup: { path: 'case-study/' } });

await browser.close();
server.kill();
console.log('screenshots written to docs/images');
