import { test, expect } from '@playwright/test';

test.describe('Left sidebar multi-category filter', () => {
  test('startup selects all categories', async ({ page }) => {
    await page.goto('/');
    const loading = page.locator('.loading-text');
    await loading.waitFor({ state: 'detached', timeout: 10000 }).catch(() => {});
    const buttons = await page.locator('.cat-btn');
    await expect(buttons).toHaveCount(6);
    // wait for grid to initialize and all to be active
    await page.waitForSelector('.cat-btn.active');
    const active = await page.locator('.cat-btn.active');
    await expect(active).toHaveCount(6);
  });

  test('select multiple categories and load area sends combined category param', async ({ page }) => {
    await page.goto('/');
    const loading = page.locator('.loading-text');
    await loading.waitFor({ state: 'detached', timeout: 10000 }).catch(() => {});
    const buttons = page.locator('.cat-btn');
    // choose two categories to keep
    const desired = [await buttons.nth(0).getAttribute('data-cat'), await buttons.nth(1).getAttribute('data-cat')];
    // deactivate all first
    for (let i = 0; i < await buttons.count(); i++) {
      const b = buttons.nth(i);
      const isActive = await b.evaluate((el) => el.classList.contains('active'));
      if (isActive) await b.click();
    }
    // select desired ones
    for (const d of desired) await page.click(`button.cat-btn[data-cat="${d}"]`);

    // wait for the load area request and assert category param contains the two desired cats
    const [r] = await Promise.all([
      page.waitForRequest('**/api/pois**', { timeout: 8000 }),
      page.click('#btn-load-area'),
    ]);
    const q = new URL(r.url());
    const cat = q.searchParams.get('category') ?? '';
    const parts = cat.split(',').map(s => s.trim()).filter(Boolean);
    expect(parts.length).toBe(2);
    expect(parts).toContain(desired[0]);
    expect(parts).toContain(desired[1]);
  });
});
