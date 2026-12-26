import { test, expect, APIRequestContext } from '@playwright/test';
import http from 'node:http';
import {
  WORKER_URL,
  TEST_DOMAIN,
  createTestAddress,
  deleteAddress,
} from '../../fixtures/test-helpers';

type Received = { body: string; path: string };

/** HTTP server that records every request it receives. */
async function startReceiver() {
  const received: Received[] = [];
  const waiters: Array<() => void> = [];
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      received.push({ body: Buffer.concat(chunks).toString('utf-8'), path: req.url || '' });
      waiters.splice(0).forEach((w) => w());
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{"ok":true}');
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '0.0.0.0', resolve));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Failed to resolve receiver port');
  const hostname = process.env.CI ? 'e2e-runner' : 'localhost';
  const baseUrl = `http://${hostname}:${addr.port}`;
  const waitFor = async (count: number, timeoutMs = 10_000) => {
    const deadline = Date.now() + timeoutMs;
    while (received.length < count && Date.now() < deadline) {
      await new Promise<void>((resolve) => {
        waiters.push(resolve);
        setTimeout(resolve, 200);
      });
    }
    return received;
  };
  return { server, received, baseUrl, waitFor };
}

const webhookFor = (url: string) => ({
  enabled: true,
  url,
  method: 'POST',
  headers: JSON.stringify({ 'Content-Type': 'application/json' }),
  body: JSON.stringify({ to: '${to}', subject: '${subject}' }),
});

async function receiveMail(request: APIRequestContext, to: string, subject: string) {
  const from = 'account-webhook@test.example.com';
  const raw = [
    `From: ${from}`, `To: ${to}`, `Subject: ${subject}`,
    `Message-ID: <${Date.now()}-${Math.random()}@test>`, 'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8', '', 'account webhook test',
  ].join('\r\n');
  const res = await request.post(`${WORKER_URL}/__test/receive_mail`, { data: { from, to, raw } });
  expect(res.ok()).toBe(true);
}

async function createUser(request: APIRequestContext, prefix: string) {
  const email = `${prefix}-${Date.now()}@${TEST_DOMAIN}`;
  const password = 'a'.repeat(64);
  expect((await request.post(`${WORKER_URL}/admin/user_settings`, {
    data: { enable: true, enableMailVerify: false },
  })).ok()).toBe(true);
  expect((await request.post(`${WORKER_URL}/user_api/register`, { data: { email, password } })).ok()).toBe(true);
  const loginRes = await request.post(`${WORKER_URL}/user_api/login`, { data: { email, password } });
  expect(loginRes.ok()).toBe(true);
  const { jwt } = await loginRes.json();
  const { user_id } = JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString('utf8'));
  return { jwt: jwt as string, userId: user_id as number };
}

test.describe('Account (per-user) webhook', () => {
  test('fires for bound addresses only, and is removed with the user', async ({ request }) => {
    const { server, received, baseUrl, waitFor } = await startReceiver();
    const bound = await createTestAddress(request, 'acct-hook-bound');
    const unbound = await createTestAddress(request, 'acct-hook-unbound');
    const user = await createUser(request, 'acct-hook');
    try {
      const bindRes = await request.post(`${WORKER_URL}/user_api/bind_address`, {
        headers: { Authorization: `Bearer ${bound.jwt}`, 'x-user-token': user.jwt },
      });
      expect(bindRes.ok()).toBe(true);

      const saveRes = await request.post(`${WORKER_URL}/user_api/webhook/settings`, {
        headers: { 'x-user-token': user.jwt },
        data: webhookFor(`${baseUrl}/account`),
      });
      expect(saveRes.ok()).toBe(true);
      const stored = await (await request.get(`${WORKER_URL}/user_api/webhook/settings`, {
        headers: { 'x-user-token': user.jwt },
      })).json();
      expect(stored.enabled).toBe(true);
      expect(stored.url).toBe(`${baseUrl}/account`);

      await receiveMail(request, unbound.address, 'to unbound');
      await receiveMail(request, bound.address, 'to bound');
      await waitFor(1);
      // give a stray delivery for the unbound address time to arrive
      await new Promise((r) => setTimeout(r, 500));
      expect(received.map((r) => JSON.parse(r.body).to)).toEqual([bound.address]);
      expect(received[0].path).toBe('/account');

      // admin can read it too
      const adminView = await (await request.get(`${WORKER_URL}/admin/users/${user.userId}/webhook`)).json();
      expect(adminView).toMatchObject({ user_id: user.userId, configured: true });

      expect((await request.delete(`${WORKER_URL}/admin/users/${user.userId}`)).ok()).toBe(true);
      const afterDelete = await request.get(`${WORKER_URL}/admin/users/${user.userId}/webhook`);
      expect(afterDelete.status()).toBe(404);
    } finally {
      server.close();
      await deleteAddress(request, bound.jwt).catch(() => {});
      await deleteAddress(request, unbound.jwt).catch(() => {});
    }
  });

  test('rejects an invalid URL', async ({ request }) => {
    const user = await createUser(request, 'acct-hook-invalid');
    try {
      const res = await request.post(`${WORKER_URL}/user_api/webhook/settings`, {
        headers: { 'x-user-token': user.jwt },
        data: { ...webhookFor('http://127.0.0.1:9/hook') },
      });
      expect(res.status()).toBe(400);
    } finally {
      await request.delete(`${WORKER_URL}/admin/users/${user.userId}`);
    }
  });
});

test.describe('Admin webhook management', () => {
  test('create address with webhook, then read, replace and delete it', async ({ request }) => {
    const { server, received, baseUrl, waitFor } = await startReceiver();
    const name = `hookcreate${Date.now()}`;
    const createRes = await request.post(`${WORKER_URL}/admin/new_address`, {
      data: { name, domain: TEST_DOMAIN, enablePrefix: false, webhook: { enabled: true, url: `${baseUrl}/created` } },
    });
    expect(createRes.ok()).toBe(true);
    const created = await createRes.json();
    try {
      const view = await (await request.get(`${WORKER_URL}/admin/address/${created.address_id}/webhook`)).json();
      expect(view.configured).toBe(true);
      expect(view.address).toBe(created.address);
      expect(view.settings.url).toBe(`${baseUrl}/created`);
      // a partial object is completed with the default headers and body
      expect(view.settings.body).toContain('${subject}');

      await receiveMail(request, created.address, 'created with webhook');
      await waitFor(1);
      expect(received[0].path).toBe('/created');

      const replaceRes = await request.post(`${WORKER_URL}/admin/address/${created.address_id}/webhook`, {
        data: { ...webhookFor(`${baseUrl}/replaced`), enabled: false },
      });
      expect(replaceRes.ok()).toBe(true);
      const replaced = await (await request.get(`${WORKER_URL}/admin/address/${created.address_id}/webhook`)).json();
      expect(replaced.settings).toMatchObject({ enabled: false, url: `${baseUrl}/replaced` });

      expect((await request.delete(`${WORKER_URL}/admin/address/${created.address_id}/webhook`)).ok()).toBe(true);
      const cleared = await (await request.get(`${WORKER_URL}/admin/address/${created.address_id}/webhook`)).json();
      expect(cleared.configured).toBe(false);
    } finally {
      server.close();
      await request.delete(`${WORKER_URL}/admin/delete_address/${created.address_id}`);
    }
  });

  test('an invalid webhook is rejected before the address is created', async ({ request }) => {
    const name = `hookinvalid${Date.now()}`;
    const res = await request.post(`${WORKER_URL}/admin/new_address`, {
      data: { name, domain: TEST_DOMAIN, enablePrefix: false, webhook: { enabled: true, url: 'http://localhost/hook' } },
    });
    expect(res.status()).toBe(400);
    const list = await (await request.get(`${WORKER_URL}/admin/address?limit=20&offset=0&query=${name}`)).json();
    expect(list.results).toEqual([]);
  });

  test('deleting an address removes its webhook', async ({ request }) => {
    const name = `hookdelete${Date.now()}`;
    const created = await (await request.post(`${WORKER_URL}/admin/new_address`, {
      data: { name, domain: TEST_DOMAIN, enablePrefix: false, webhook: { enabled: false, url: '' } },
    })).json();
    expect((await request.delete(`${WORKER_URL}/admin/delete_address/${created.address_id}`)).ok()).toBe(true);
    // re-create the same address: it must not inherit the old webhook
    const again = await (await request.post(`${WORKER_URL}/admin/new_address`, {
      data: { name, domain: TEST_DOMAIN, enablePrefix: false },
    })).json();
    try {
      const view = await (await request.get(`${WORKER_URL}/admin/address/${again.address_id}/webhook`)).json();
      expect(view.configured).toBe(false);
    } finally {
      await request.delete(`${WORKER_URL}/admin/delete_address/${again.address_id}`);
    }
  });

  test('unknown address or user returns 404', async ({ request }) => {
    expect((await request.get(`${WORKER_URL}/admin/address/999999999/webhook`)).status()).toBe(404);
    expect((await request.get(`${WORKER_URL}/admin/users/999999999/webhook`)).status()).toBe(404);
  });
});
