import { expect, test } from '@playwright/test';

test.describe('demo lab', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('./');
    await expect(page.locator('#t-fail')).toHaveText('6');
  });

  test('launch-day scenario reports failures grouped by type', async ({ page }) => {
    await expect(page.locator('#verdict')).toContainText('6 of 16 old URLs lose their entry path');
    await page.locator('[data-filter="redirect-loop"]').click();
    const loop = page.locator('.route');
    await expect(loop).toHaveCount(1);
    await expect(loop).toContainText('/sale.html');
    await expect(loop).toContainText('back to /deals');
  });

  test('repaired scenario is clean', async ({ page }) => {
    await page.locator('[data-scenario="repaired"]').click();
    await expect(page.locator('#t-fail')).toHaveText('0');
    await expect(page.locator('#t-pass')).toHaveText('16');
  });

  test('editing the rules re-runs the check', async ({ page }) => {
    await page.getByRole('button', { name: 'Add the missing size guide rule' }).click();
    await expect(page.locator('#t-fail')).toHaveText('5');
    await expect(page.locator('#edited')).toBeVisible();
    await page.getByRole('button', { name: 'Break the homepage with a loop' }).click();
    await expect(page.locator('#t-fail')).toHaveText('6');
  });

  test('request graph and report tabs', async ({ page, isMobile }) => {
    await page.getByRole('tab', { name: 'Request graph' }).click();
    await expect(page.locator('#map svg')).toBeVisible();
    await expect(page.locator('#cycles')).toContainText('/deals → /offers/winter → /deals');
    await page.getByRole('tab', { name: 'Report' }).click();
    await page.locator('[data-format="json"]').click();
    await expect(page.locator('#report-out')).toContainText('"tool": "seo-migration-lab"');
    // Mobile emulation does not emit blob downloads; the desktop project covers it.
    if (isMobile) return;
    const download = page.waitForEvent('download');
    await page.locator('#download').click();
    expect((await download).suggestedFilename()).toBe('migration-report.json');
  });

  test('shows a parse error for invalid rules', async ({ page }) => {
    await page.locator('#rules').fill('/broken-rule-without-target');
    await expect(page.locator('#lab-error')).toContainText('Line 1');
  });

  test('no horizontal page scroll', async ({ page }) => {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test('case study shows before and after evidence', async ({ page }) => {
  await page.goto('./case-study/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Six lost entry paths');
  await expect(page.locator('.finding')).toHaveCount(10);
  await expect(page.locator('.evidence tbody tr')).toHaveCount(16);
});
