import { test, expect } from '@playwright/test';

test.describe('OSM Explorer end-to-end', () => {
  test('frontend loads, tiles requested, tileserver and backend respond', async ({ page, request }) => {
    const tileRequests: string[] = [];
    page.on('request', (req) => {
      const u = req.url();
      if (u.includes('tile.openstreetmap.org') || /\.png$/.test(u) || /tileserver/.test(u)) tileRequests.push(u);
    });

    await page.goto('/');

    // wait for initial loading text to disappear so the header is unambiguous
    const loading = page.locator('.loading-text');
    await loading.waitFor({ state: 'detached', timeout: 10000 }).catch(() => {});

    // assert the main title is visible
    await expect(page.getByText('OSM Explorer').first()).toBeVisible();

    // wait a short time for tiles to be requested
    await page.waitForTimeout(3000);
    expect(tileRequests.length).toBeGreaterThan(0);

    // check tileserver health
    const tileserver = await request.get('http://localhost:8080/health');
    expect(tileserver.ok()).toBeTruthy();

    // check backend /api/pois with bbox (should return JSON even if empty)
    const pois = await request.get('http://localhost:3001/api/pois?bbox=9.17,45.45,9.20,45.48');
    expect(pois.ok()).toBeTruthy();
    const json = await pois.json();
    expect(json).toHaveProperty('success');
  });
});
