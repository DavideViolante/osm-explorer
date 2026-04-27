import { test, expect } from '@playwright/test';

test.describe('Bookmarks API', () => {
  test('create, list, delete bookmark via API', async ({ request }) => {
    const sessionId = 'playwright-session-1';

    // Create bookmark
    const create = await request.post('http://localhost:3001/api/bookmarks', {
      headers: { 'x-session-id': sessionId, 'content-type': 'application/json' },
      data: { name: 'Test Bookmark', description: 'E2E test', latitude: 45.0, longitude: 9.0 },
    });
    expect(create.status()).toBe(201);
    const created = await create.json();
    expect(created).toHaveProperty('success', true);
    expect(created).toHaveProperty('data');
    const id = created.data.id;

    // List bookmarks
    const list = await request.get('http://localhost:3001/api/bookmarks', {
      headers: { 'x-session-id': sessionId },
    });
    expect(list.ok()).toBeTruthy();
    const listJson = await list.json();
    expect(listJson).toHaveProperty('success', true);
    expect(Array.isArray(listJson.data)).toBeTruthy();
    expect(listJson.data.some((b: any) => b.id === id)).toBeTruthy();

    // Delete bookmark
    const del = await request.delete(`http://localhost:3001/api/bookmarks/${id}`, {
      headers: { 'x-session-id': sessionId },
    });
    expect(del.ok()).toBeTruthy();
    const delJson = await del.json();
    expect(delJson).toHaveProperty('success', true);
  });
});
