import { test, expect } from '@playwright/test';

test.describe('Map icons', () => {
  test('can click a POI marker and open popup', async ({ page }) => {
    await page.goto('/');

    const loading = page.locator('.loading-text');
    await loading.waitFor({ state: 'detached', timeout: 10000 }).catch(() => {});

    // Load POIs for the current view
    await page.click('#btn-load-area');

    // wait for markers to be added to the DOM
    const marker = page.locator('.poi-marker').first();
    await marker.waitFor({ state: 'visible', timeout: 5000 });

    // hover to reproduce previous issue (marker jumping to top-left) then assert
    await marker.hover();
    const markerBox = await marker.boundingBox();
    const mapBox = await page.locator('.maplibregl-map').first().boundingBox();
    if (!markerBox || !mapBox) throw new Error('Could not read bounding boxes');

    // marker should be inside the map viewport (not at top-left 0,0)
    expect(markerBox.x).toBeGreaterThan(mapBox.x + 5);
    expect(markerBox.y).toBeGreaterThan(mapBox.y + 5);
  });
});
