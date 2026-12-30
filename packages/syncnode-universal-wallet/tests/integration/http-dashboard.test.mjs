import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createV25App } from '../../../syncnode-v2.4/server/v25-workflow.mjs';

test('V2.5 serves the compatibility dashboard and does not claim production success', async (t) => {
  const app = createV25App({ engine: {}, services: {} });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const redirect = await fetch(origin + '/workflow/universal-wallet.html', { redirect: 'manual' });
  assert.equal(redirect.status, 302);
  const page = await fetch(origin + '/workflow/universal-wallet/apps/web/dashboard.html');
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /目录不等于已安装/);
  assert.match(html, /连接不等于交易授权/);
  const script = await fetch(origin + '/workflow/universal-wallet/packages/compatibility-status/index.mjs');
  assert.equal(script.status, 200);
});
