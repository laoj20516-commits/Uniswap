import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';

async function startServer(t) {
  const server = spawn(process.execPath, [fileURLToPath(new URL('../serve.mjs', import.meta.url))], {
    env: {...process.env, SYNCNODE_TRON_PORT: '0', SYNCNODE_TRON_BIND: '', SYNCNODE_TRON_WC_PROJECT_ID: ''},
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  t.after(() => server.kill());
  const [line] = await once(server.stdout, 'data');
  return 'http://' + line.toString().trim().split(' ').at(-1);
}

test('should pin the page to the /tron/ base so it loads identically at /tron and /tron/', async t => {
  const origin = await startServer(t);
  const response = await fetch(origin + '/');
  const html = await response.text();
  assert.match(html, /<base href="\/tron\/">/);
  assert.match(html, /src="app\.js"/);
  assert.doesNotMatch(html, /(src|href)="\/(?!tron\/")/);
  assert.match(response.headers.get('content-security-policy'), /base-uri 'self'/);
});

test('should serve the same resources with and without the /tron prefix', async t => {
  const origin = await startServer(t);
  for (const path of ['/', '/app.js', '/config.json', '/health', '/manifest.webmanifest']) {
    const bare = await fetch(origin + path);
    const prefixed = await fetch(origin + '/tron' + path);
    assert.equal(bare.status, 200, path);
    assert.equal(prefixed.status, 200, '/tron' + path);
    assert.equal(await prefixed.text(), await bare.text(), path);
  }
  assert.equal((await fetch(origin + '/tron')).status, 200);
});

test('should not treat look-alike prefixes or nested prefixes as the base path', async t => {
  const origin = await startServer(t);
  for (const path of ['/tronx/app.js', '/tron/tron/app.js', '/TRON/app.js', '/tron/../app.js.map', '/slash-redirect/tron']) {
    assert.equal((await fetch(origin + path)).status, 404, path);
  }
  assert.equal((await fetch(origin + '/tron/app.js', {method: 'POST'})).status, 405);
});
