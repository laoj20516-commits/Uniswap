// Fixture for p20 (NOT a *.test.mjs, never collected on its own). Run via `node --test` in a child process with DIAG_MODE=pass|throw|timeout.
// Controlled/simulated failures only: this is NOT a reproduction of the original RC2 timeout.
import {EventEmitter} from 'node:events';
import http from 'node:http';
import test from 'node:test';
import {CANARIES} from './p20-canaries.mjs';
import {withFailureDiagnostics} from '../../../syncnode-v2.4/test-v25/helpers/failure-diagnostics.mjs';

const MODE = process.env.DIAG_MODE;
function fakeRequest(url, {nav = false, why = 'net::ERR_ABORTED'} = {}) {
  return {url: () => url, isNavigationRequest: () => nav, failure: () => ({errorText: why})};
}

test('diagnostics fixture', {timeout: MODE === 'timeout' ? 1500 : 20_000}, withFailureDiagnostics('fixture', async (t, diag) => {
  diag.phase('phase-a');
  const server = http.createServer((req, res) => {
    const path = new URL(req.url, 'http://x').pathname;
    diag.httpMiddleware()({method: req.method, path}, res, () => {
      if (path === '/slow') return; // never answers
      res.end('ok');
    });
  });
  diag.watchServer(server, 'fixture-http');
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }));
  const base = `http://127.0.0.1:${server.address().port}`;

  const page = new EventEmitter();
  const main = {url: () => `${base}/home?token=${CANARIES.token}`};
  page.mainFrame = () => main;
  diag.watchPage(page, 'page');

  const response = await fetch(`${base}/api/ping?token=${CANARIES.token}`, {
    method: 'POST',
    headers: {authorization: `Bearer ${CANARIES.token}`, cookie: `sid=${CANARIES.cookie}`},
    body: JSON.stringify({password: CANARIES.token}),
  });
  await response.text();

  page.emit('framenavigated', main);
  page.emit('request', fakeRequest(`${base}/pending?token=${CANARIES.token}`));
  const gone = fakeRequest(`${base}/gone?token=${CANARIES.token}`, {nav: true});
  page.emit('request', gone);
  page.emit('requestfailed', gone);
  page.emit('pageerror', new Error(`boom ${CANARIES.token}`));

  // BC02: a request that reached the server vs. a client-level error (message carries a token-like string)
  server.emit('clientError', Object.assign(new Error(`bad request ${CANARIES.token}`), {code: 'HPE_FIXTURE'}));
  diag.navStart('fixture-nav');
  // the async process-count sample needs a moment (tasklist on Windows)
  if (MODE === 'throw') await new Promise((resolve) => setTimeout(resolve, 3000));

  diag.phase('phase-b');
  if (MODE === 'throw') throw new Error(`failed with ${CANARIES.token} for ${CANARIES.address}`);
  if (MODE === 'timeout') {
    diag.phase('hang');
    await fetch(`${base}/slow?token=${CANARIES.token}`, {signal: t.signal}).catch(() => {});
    await new Promise(() => {});
  }
}));
