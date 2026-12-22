import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createIntegration} from './integration.mjs';

test('directory sanitizes entries and retains last good data across an upstream failure', async () => {
  let time = 0;
  let fail = false;
  const integration = createIntegration({projectId: 'a'.repeat(32), now: () => time,
    fetcher: async url => {
      assert.equal(url.hostname, 'api.web3modal.org');
      if (fail) throw Error('offline');
      return Response.json({data: [
        {name: 'Example', chains: ['tron:0x2b6653dc'], injected: 'never returned'},
        {name: '<script>', chains: ['tron:0x2b6653dc']},
      ]});
    }});
  const result = await integration.directory();
  assert.deepEqual(result.data, [{name: 'Example', chains: ['tron:0x2b6653dc'], source: 'WalletGuide', compatibility: 'TEST_NOT_VERIFIED'}]);
  time = 60001;
  fail = true;
  assert.equal((await integration.directory()).status, 'stale');
  time += 60001;
  fail = false;
  assert.equal((await integration.directory()).status, 'live');
});

test('SyncNode failure recovers and exposes only read-only status', async () => {
  let time = 0;
  let fail = true;
  const integration = createIntegration({now: () => time, fetcher: async (url, options) => {
    assert.equal(options.redirect, 'error');
    if (fail) throw Error('offline');
    if (url.endsWith('/pwa/')) return new Response('<html>');
    if (url.endsWith('/api/status')) return Response.json({version: '2.5', broadcastEnabled: false, owner: 'omit'});
    return Response.json({enabled: true, projectId: 'omit'});
  }});
  assert.equal((await integration.syncnode()).status, 'unavailable');
  fail = false;
  time = 10001;
  assert.deepEqual((await integration.syncnode()).data, {relayPageAvailable: true,
    workflowVersion: '2.5', broadcastEnabled: false, walletConnectConfigured: true});
});

test('session monitor strips wallet data and never marks stale observations live', async () => {
  let now = 0;
  let fail = false;
  const service = createIntegration({now: () => now, fetcher: async () => {
    if (fail) throw Error('offline');
    return Response.json({unified: {sessionSync: true, v24Relay: 'CONNECTED',
      v25Workflow: 'WAITING_OWNER_SESSION', walletAddress: 'suppressed', pairId: 'suppressed'}});
  }});
  assert.deepEqual((await service.session()).data,
    {synchronized:true, relay:'CONNECTED', workflow:'WAITING_OWNER_SESSION'});
  now = 5001;
  fail = true;
  assert.equal((await service.session()).status, 'stale');
  now = 12000;
  fail = false;
  assert.equal((await service.session()).status, 'live');
});

test('isolated HTTP directory fault expires cached results and recovers', async t => {
  const {createServer} = await import('node:http');
  const {once} = await import('node:events');
  let time = 0;
  let fail = false;
  let attempts = 0;
  const server = createServer((_req, res) => {
    attempts++;
    res.writeHead(fail ? 503 : 200, {'Content-Type':'application/json'});
    res.end(JSON.stringify(fail ? {} : {data:[{name:'Fixture', chains:['tron:0x2b6653dc']}]}));
  });
  server.listen(0, '127.0.0.1');
  await once(server,'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const service = createIntegration({projectId:'a'.repeat(32), now:() => time, sleep:async()=>{},
    fetcher: (_url, options) => fetch('http://127.0.0.1:' + server.address().port, options)});
  assert.equal((await service.directory()).status,'live');
  fail = true;
  time = 60001;
  assert.equal((await service.directory()).status,'stale');
  assert.equal(attempts,3);
  time = 301000;
  assert.deepEqual(await service.directory(),{status:'expired',data:null,checkedAt:0});
  fail = false;
  time += 3000;
  assert.equal((await service.directory()).status,'live');
});
