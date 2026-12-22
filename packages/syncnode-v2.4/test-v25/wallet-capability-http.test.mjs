import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { createV25App } from '../server/v25-workflow.mjs';
import {isolateWorkflowArtifacts} from './helpers/workflow-artifacts.mjs';
isolateWorkflowArtifacts();

test('serves historical wallet evidence and shared discovery through the existing app', async t => {
  const app = createV25App({ engine: {}, services: {} });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const response = await fetch(origin + '/api/wallet/capabilities');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const report = await response.json();
  assert.equal(report.entryKey, 'TronLink@4.11.2+tronweb.6.5.1/nile');
  assert.equal(report.historicalOnly, true);
  assert.equal(report.realSignatureVerified, false);
  assert.equal(report.statuses['tronWeb.trx.sign'], 'detected');
  assert.equal(Object.keys(report.observations).length, 4);
  assert.match(report.observations['tronWeb.trx.getBlockByNumber'].evidence, /Nile genesis/);
  assert.equal(report.observations['tronWeb.trx.sign'], undefined);
  const discovery = await fetch(origin + '/workflow/wallet-discovery.mjs');
  assert.equal(discovery.status, 200);
  assert.match(await discovery.text(), /TIP6963:requestProvider/);
});
