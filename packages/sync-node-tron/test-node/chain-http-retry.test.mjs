import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createChain, networkErrorCode, resolveNileRpcHosts } from '../scripts/chain.mjs';

/** A node that resets the first `drops` connections per endpoint, then answers. */
async function flakyNode({ drops }) {
  const seen = {};
  const server = http.createServer((req, res) => {
    seen[req.url] = (seen[req.url] ?? 0) + 1;
    if (seen[req.url] <= drops) return req.socket.destroy();
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: true, path: req.url }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const host = `http://127.0.0.1:${server.address().port}`;
  return { host, seen, close: () => new Promise((resolve) => server.close(resolve)) };
}

test('should retry a read-only call after dropped connections and return the answer', async () => {
  const node = await flakyNode({ drops: 2 });
  const chain = createChain({ host: node.host, expectedChainId: 1, retryDelaysMs: [1, 1] });
  assert.deepEqual(await chain.http('wallet/getaccount', { address: '41' }), { ok: true, path: '/wallet/getaccount' });
  assert.equal(node.seen['/wallet/getaccount'], 3);
  await node.close();
});

test('should give up after the bounded attempts with the endpoint and error code in the message', async () => {
  const node = await flakyNode({ drops: 10 });
  const chain = createChain({ host: node.host, expectedChainId: 1, retryDelaysMs: [1, 1] });
  await assert.rejects(chain.http('wallet/getchainparameters', {}), /wallet\/getchainparameters: network error \S+ talking to .* \(after 3 attempts\)/);
  assert.equal(node.seen['/wallet/getchainparameters'], 3);
  await node.close();
});

test('should send a broadcast exactly once when the connection drops and report it as unknown', async () => {
  const node = await flakyNode({ drops: 10 });
  const chain = createChain({ host: node.host, expectedChainId: 1, retryDelaysMs: [1, 1] });
  const r = await chain.broadcastOnce({ txID: 'aa', raw_data: {} });
  assert.equal(r.result, null);
  assert.match(r.error, /wallet\/broadcasttransaction: network error/);
  assert.equal(node.seen['/wallet/broadcasttransaction'], 1);
  await node.close();
});

async function replyNode(body) {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' }).end(body);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { host: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((resolve) => server.close(resolve)) };
}

test('should report a broadcast reply with neither result:true nor an error code as unknown, not refused', async () => {
  for (const body of ['{}', '{"txid":"aa"}', '""', 'not json', '{"result":false}', '{"code":"SUCCESS"}']) {
    const node = await replyNode(body);
    try {
      const chain = createChain({ host: node.host, expectedChainId: 1, retryDelaysMs: [] });
      const r = await chain.broadcastOnce({ txID: 'aa', raw_data: {} });
      assert.equal(r.result, null, body);
      assert.match(r.error, /neither result:true nor an error code/, body);
    } finally {
      await node.close();
    }
  }
});

test('should report a broadcast reply with a TRON error code as refused and keep the code', async () => {
  const node = await replyNode(JSON.stringify({ code: 'SIGERROR', txid: 'aa', message: Buffer.from('bad sig').toString('hex') }));
  try {
    const chain = createChain({ host: node.host, expectedChainId: 1, retryDelaysMs: [] });
    const r = await chain.broadcastOnce({ txID: 'aa', raw_data: {} });
    assert.deepEqual([r.result, r.code], [false, 'SIGERROR']);
  } finally {
    await node.close();
  }
});

test('should not fail public Nile hosts over to loopback TRE URLs', () => {
  assert.deepEqual(resolveNileRpcHosts('http://127.0.0.1:8090'), ['http://127.0.0.1:8090']);
  assert.deepEqual(resolveNileRpcHosts('https://nile.trongrid.io'), [
    'https://nile.trongrid.io',
    'https://api.nileex.io',
  ]);
});

test('should fail over to a second host after the primary resets the connection', async () => {
  const down = await flakyNode({ drops: 10 });
  const up = await replyNode(JSON.stringify({ ok: true, path: '/wallet/getaccount' }));
  try {
    const chain = createChain({
      host: down.host,
      hosts: [up.host],
      expectedChainId: 1,
      retryDelaysMs: [],
    });
    assert.deepEqual(await chain.http('wallet/getaccount', { address: '41' }), { ok: true, path: '/wallet/getaccount' });
    assert.equal(chain.host, up.host);
  } finally {
    await down.close();
    await up.close();
  }
});

test('should cache Nile genesis between assertChain calls', async () => {
  let hits = 0;
  const genesis = '00'.repeat(28) + '00000001';
  const server = http.createServer((req, res) => {
    hits += 1;
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ blockID: genesis }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const host = `http://127.0.0.1:${server.address().port}`;
  try {
    const chain = createChain({ host, expectedChainId: 1, retryDelaysMs: [], genesisCacheMs: 60_000 });
    assert.equal(await chain.assertChain(), 1);
    assert.equal(await chain.assertChain(), 1);
    assert.equal(hits, 1);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('should classify only undici connection failures as network errors', () => {
  assert.equal(networkErrorCode(new TypeError('fetch failed', { cause: { code: 'ECONNRESET' } })), 'ECONNRESET');
  assert.equal(networkErrorCode(new TypeError('fetch failed')), 'FETCH_FAILED');
  assert.equal(networkErrorCode(new TypeError('x is not a function')), null);
  assert.equal(networkErrorCode(new DOMException('timed out', 'TimeoutError')), null);
  assert.equal(networkErrorCode(Error('wallet/getaccount HTTP 500')), null);
});
