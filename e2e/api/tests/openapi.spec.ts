import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { WORKER_URL } from '../../fixtures/test-helpers';

const ADMIN_ROUTES_FILE = fileURLToPath(new URL('../../../worker/src/admin_api/index.ts', import.meta.url));

test.describe('OpenAPI document', () => {
  test('is served publicly as OpenAPI 3.1 JSON', async ({ request }) => {
    const res = await request.get(`${WORKER_URL}/open_api/openapi.json`);
    expect(res.ok()).toBe(true);
    const spec = await res.json();
    expect(spec.openapi).toBe('3.1.0');
    expect(spec.components.securitySchemes.AdminAuth).toMatchObject({ in: 'header', name: 'x-admin-auth' });
    expect(spec.servers[0].url).toBeTruthy();
  });

  test('documents every registered /admin route', async ({ request }) => {
    const spec = await (await request.get(`${WORKER_URL}/open_api/openapi.json`)).json();
    const source = readFileSync(ADMIN_ROUTES_FILE, 'utf8');
    const routes = [...source.matchAll(/api\.(get|post|put|delete)\('\/?(admin\/[^']*)'/g)];
    expect(routes.length).toBeGreaterThan(50);
    const missing = routes
      .map(([, method, route]) => [method, '/' + route.replace(/:(\w+)/g, '{$1}')])
      .filter(([method, route]) => !spec.paths[route]?.[method]);
    expect(missing).toEqual([]);
  });
});
