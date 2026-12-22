import { test, expect } from '@playwright/test';
import { freePort, newStore, startLab } from './lab-server.mjs';

let lab;
let port;
let store;

async function boot(env = {}) {
  port = await freePort();
  store = newStore();
  lab = await startLab({ port, store, env });
  return lab;
}

test.afterEach(async () => {
  if (lab) await lab.stop();
  lab = null;
});

const tid = (page, id) => page.getByTestId(id);

async function holder(request, action, body) {
  const map = {
    heartbeat: ['post', '/api/holder/heartbeat'],
    pending: ['get', '/api/holder/pending'],
    decide: ['post', '/api/holder/decide'],
  };
  const [method, p] = map[action];
  const res = await request[method](`${lab.url}${p}`, body ? { data: body } : undefined);
  return res.json();
}

async function startRequest(page) {
  await page.goto(lab.url);
  await expect(tid(page, 'wallet-address')).toHaveText(/^LAB[0-9a-f]{32}$/);
  await tid(page, 'btn-request').click();
  await expect(tid(page, 'request-id')).toHaveText(/^[0-9a-f-]{36}$/);
  return (await tid(page, 'request-id').textContent()).trim();
}

test('approve: delivered request is approved by the mock holder and gates turn green', async ({ page, request }) => {
  await boot();
  await startRequest(page);
  await holder(request, 'heartbeat');
  await expect(tid(page, 'status-category')).toHaveText('WAITING_UNDELIVERED');
  const { pending } = await holder(request, 'pending');
  expect(pending).toHaveLength(1);
  await expect(tid(page, 'status-category')).toHaveText('WAITING_DELIVERED');
  await holder(request, 'decide', { id: pending[0].id, decision: 'approve' });
  await expect(tid(page, 'status-category')).toHaveText('APPROVED');
  await expect(tid(page, 'gate-g3')).toHaveText('PASS');
  await expect(tid(page, 'gate-g5')).toHaveText('BLOCKED_BY_G4');
  await tid(page, 'btn-vault').click();
  await expect(tid(page, 'vault-configured')).toHaveText('true');
  await expect(tid(page, 'gate-g5')).toHaveText('PASS');
  await expect(tid(page, 'bound-count')).toHaveText('1');
  await expect(tid(page, 'lab-banner')).toContainText('PRODUCTION_E2E_SUCCESS=false');
});

test('reject: holder rejection is terminal and binds nothing', async ({ page, request }) => {
  await boot();
  await startRequest(page);
  await holder(request, 'heartbeat');
  const { pending } = await holder(request, 'pending');
  await holder(request, 'decide', { id: pending[0].id, decision: 'reject' });
  await expect(tid(page, 'status-code')).toHaveText('DEVICE_APPROVAL_REJECTED');
  await expect(tid(page, 'bound-count')).toHaveText('0');
  await expect(tid(page, 'btn-request')).toBeEnabled();
});

test('timeout: an undecided request expires into DEVICE_APPROVAL_TIMEOUT and allows a new request', async ({ page, request }) => {
  await boot({ LAB_TTL_MS: '2500' });
  const first = await startRequest(page);
  await holder(request, 'heartbeat');
  await expect(tid(page, 'status-code')).toHaveText('DEVICE_APPROVAL_TIMEOUT', { timeout: 10_000 });
  await expect(tid(page, 'btn-request')).toBeEnabled();
  await tid(page, 'btn-request').click();
  await expect(tid(page, 'request-id')).not.toHaveText(first);
});

test('offline: a holder without heartbeat is reported offline, not timed out', async ({ page }) => {
  await boot({ LAB_OFFLINE_MS: '1000' });
  await startRequest(page);
  await expect(tid(page, 'status-code')).toHaveText('HOLDER_OFFLINE');
  await expect(tid(page, 'status-stage')).toHaveText('HOLDER_PRESENCE');
});

test('duplicate: rapid repeated clicks create exactly one pending request', async ({ page, request }) => {
  await boot();
  await page.goto(lab.url);
  await expect(tid(page, 'wallet-address')).toHaveText(/^LAB/);
  await page.evaluate(() => {
    const b = document.querySelector('[data-testid="btn-request"]');
    b.click();
    b.click();
    b.click();
  });
  await expect(tid(page, 'request-id')).toHaveText(/^[0-9a-f-]{36}$/);
  await holder(request, 'heartbeat');
  const { pending } = await holder(request, 'pending');
  expect(pending).toHaveLength(1);
});

test('duplicate: concurrent submissions with one idempotency key resolve to one request', async ({ request }) => {
  await boot();
  await request.post(`${lab.url}/api/session`);
  const send = () => request.post(`${lab.url}/api/approval/request`, { data: { idempotencyKey: 'same-key' } }).then((r) => r.json());
  const results = await Promise.all([send(), send(), send()]);
  expect(new Set(results.map((r) => r.id)).size).toBe(1);
  expect(results.filter((r) => r.deduplicated === false)).toHaveLength(1);
});

test('refresh: reloading the page resumes the same pending request', async ({ page, request }) => {
  await boot();
  const id = await startRequest(page);
  await page.reload();
  await expect(tid(page, 'request-id')).toHaveText(id);
  await holder(request, 'heartbeat');
  await holder(request, 'decide', { id, decision: 'approve' });
  await expect(tid(page, 'status-category')).toHaveText('APPROVED');
});

test('restart: the pending request survives a server process restart', async ({ page, request }) => {
  await boot();
  const id = await startRequest(page);
  await lab.stop();
  await expect(tid(page, 'status-code')).toHaveText('DEVICE_RELAY_UNAVAILABLE');
  lab = await startLab({ port, store });
  await holder(request, 'heartbeat');
  await expect(tid(page, 'request-id')).toHaveText(id);
  await holder(request, 'decide', { id, decision: 'approve' });
  await expect(tid(page, 'status-category')).toHaveText('APPROVED');
  await expect(tid(page, 'bound-count')).toHaveText('1');
});

test('comm error: a relay outage reads as unknown status and recovers without a new request', async ({ page, request }) => {
  await boot();
  const id = await startRequest(page);
  await request.post(`${lab.url}/api/lab/relay`, { data: { down: true } });
  await expect(tid(page, 'status-category')).toHaveText('COMM_ERROR');
  await request.post(`${lab.url}/api/lab/relay`, { data: { down: false } });
  await holder(request, 'heartbeat');
  await expect(tid(page, 'status-category')).toHaveText('WAITING_UNDELIVERED');
  await expect(tid(page, 'request-id')).toHaveText(id);
});

test('crash guard: a non-JSON response shows a recovery panel instead of a white screen', async ({ page }) => {
  await boot();
  await page.goto(lab.url);
  await expect(tid(page, 'wallet-address')).toHaveText(/^LAB/);
  await page.evaluate(() => window.__labForceBadJson());
  await expect(tid(page, 'error-panel')).toBeVisible();
  await expect(tid(page, 'error-code')).toHaveText('NON_JSON_RESPONSE');
  await expect(tid(page, 'lab-banner')).toBeVisible();
  await tid(page, 'btn-recover').click();
  await expect(tid(page, 'error-panel')).toBeHidden();
  await expect(tid(page, 'wallet-address')).toHaveText(/^LAB/);
});

test('isolation: an approved lab approval is rejected by the real-flow gate', async ({ page, request }) => {
  await boot();
  const id = await startRequest(page);
  await holder(request, 'heartbeat');
  await holder(request, 'decide', { id, decision: 'approve' });
  await expect(tid(page, 'status-category')).toHaveText('APPROVED');
  const res = await request.post(`${lab.url}/api/real-flow/check`, { data: { id } });
  expect(res.status()).toBe(403);
  expect((await res.json()).code).toBe('MOCK_APPROVAL_REJECTED_BY_REAL_FLOW');
});
