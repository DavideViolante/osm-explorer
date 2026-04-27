import { test, expect } from '@playwright/test';

test.describe('Left sidebar', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    const loading = page.locator('.loading-text');
    await loading.waitFor({ state: 'detached', timeout: 10000 }).catch(() => {});
  });

  test('filters by category', async ({ page }) => {
    // intercept requests to verify category param is sent
    const reqs: string[] = [];
    page.on('request', (r) => {
      const u = r.url();
      if (u.includes('/api/pois')) reqs.push(u);
    });

    // deactivate all, then select tourism only
    const buttons = page.locator('button.cat-btn');
    for (let i = 0; i < await buttons.count(); i++) {
      const b = buttons.nth(i);
      const isActive = await b.evaluate((el) => el.classList.contains('active'));
      if (isActive) await b.click();
    }
    await page.click('button.cat-btn[data-cat="tourism"]');
    const [reqTourism] = await Promise.all([
      page.waitForRequest('**/api/pois**', { timeout: 8000 }),
      page.click('#btn-load-area'),
    ]);
    expect(new URL(reqTourism.url()).searchParams.get('category')).toBe('tourism');

    // switch to a different category and ensure the request includes the new category
    reqs.length = 0; // clear
    // deactivate all, then select shop only
    for (let i = 0; i < await buttons.count(); i++) {
      const b = buttons.nth(i);
      const isActive = await b.evaluate((el) => el.classList.contains('active'));
      if (isActive) await b.click();
    }
    await page.click('button.cat-btn[data-cat="shop"]');
    const [reqShop] = await Promise.all([
      page.waitForRequest('**/api/pois**', { timeout: 8000 }),
      page.click('#btn-load-area'),
    ]);
    expect(new URL(reqShop.url()).searchParams.get('category')).toBe('shop');
  });

  test('updates radius display when changed', async ({ page }) => {
    // change slider value to 2000 and assert display text
    await page.$eval('#radius-slider', (el, v) => {
      const inp = el as HTMLInputElement;
      inp.value = String(v);
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      inp.dispatchEvent(new Event('change', { bubbles: true }));
    }, 2000);

    const disp = page.locator('#radius-display');
    await expect(disp).toHaveText('2.0 km');
  });

  test('loads nearby places when locating (geolocation)', async ({ page }) => {
    // allow geolocation and set a coordinate near the demo data (Milan)
    await page.context().grantPermissions(['geolocation']);
    await page.context().setGeolocation({ latitude: 45.464, longitude: 9.19 });

    await page.click('#btn-locate');

    // wait for POI list or markers to appear
    const card = page.locator('.poi-card').first();
    await card.waitFor({ state: 'visible', timeout: 10000 });

    const cardsCount = await page.locator('.poi-card').count();
    const markersCount = await page.locator('.poi-marker').count();
    expect(cardsCount).toBeGreaterThan(0);
    expect(markersCount).toBeGreaterThan(0);
  });
});
