import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { WORKER_URL } from '../../fixtures/test-helpers';

const workerFile = (path: string) => fileURLToPath(new URL(`../../../worker/src/${path}`, import.meta.url));
const ADMIN_ROUTES_FILE = workerFile('admin_api/index.ts');
// files that register the non-admin routes with full paths
const CLIENT_ROUTE_FILES = [
  'mails_api/index.ts', 'mails_api/send_mail_api.ts', 'user_api/index.ts', 'commom_api.ts', 'open_api/auth.ts',
].map(workerFile);
// mails_api/web_push.ts is mounted under /api/web_push with relative paths
const WEB_PUSH_ROUTES = [['post', '/api/web_push'], ['put', '/api/web_push'], ['delete', '/api/web_push'], ['post', '/api/web_push/check']];
const toSpecPath = (route: string) => route.replace(/:(\w+)/g, '{$1}');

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

  test('documents every mailbox, user and public route', async ({ request }) => {
    const spec = await (await request.get(`${WORKER_URL}/open_api/openapi.json`)).json();
    const routes = CLIENT_ROUTE_FILES.flatMap(file => [
      ...readFileSync(file, 'utf8').matchAll(/api\.(get|post|put|delete|patch)\('(\/(?:api|user_api|open_api|external)\/[^']*)'/g),
    ].map(([, method, route]) => [method, route]));
    routes.push(...WEB_PUSH_ROUTES);
    expect(routes.length).toBeGreaterThan(60);
    const missing = routes.filter(([method, route]) => !spec.paths[toSpecPath(route)]?.[method]);
    expect(missing).toEqual([]);
  });

  test('marks each route with the credential it reads', async ({ request }) => {
    const spec = await (await request.get(`${WORKER_URL}/open_api/openapi.json`)).json();
    const schemes = (path: string, method: string) => spec.paths[path][method].security.map((s: object) => Object.keys(s));
    expect(schemes('/admin/address', 'get')).toEqual([['AdminAuth'], ['UserAccessToken']]);
    expect(schemes('/api/mails', 'get')).toEqual([['AddressJwt']]);
    expect(schemes('/user_api/settings', 'get')).toEqual([['UserToken']]);
    expect(schemes('/user_api/bind_address', 'post')).toEqual([['UserToken', 'AddressJwt'], ['UserToken', 'AddressJwt', 'UserAccessToken']]);
    expect(schemes('/api/send_mail', 'post')).toEqual([['AddressJwt'], ['AddressJwt', 'UserAccessToken']]);
    expect(schemes('/user_api/login', 'post')).toEqual([]);
    expect(schemes('/open_api/settings', 'get')).toEqual([]);
    expect(spec.components.securitySchemes.UserAccessToken).toMatchObject({ in: 'header', name: 'x-user-access-token' });
  });
});
