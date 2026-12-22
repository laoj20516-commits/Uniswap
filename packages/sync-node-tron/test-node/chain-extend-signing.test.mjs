import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createRequire } from 'node:module';
import { createChain } from '../scripts/chain.mjs';
import { canonical } from '../scripts/unified-workflow/policy.mjs';
import { deriveOwnerHex41 } from '../scripts/local-wallet-keyfile.mjs';
const require = createRequire(import.meta.url);
const { utils } = require('tronweb');

const OWNER = deriveOwnerHex41('11'.repeat(32));

/** A node-built AccountPermissionUpdate without fee_limit or memo data, about to expire. */
function nodeBuiltPermissionUpdate() {
  const now = Date.now();
  const raw_data = {
    contract: [{ type: 'AccountPermissionUpdateContract', parameter: { value: { owner_address: OWNER, owner: { type: 0, permission_name: 'owner', threshold: 1, keys: [{ address: OWNER, weight: 1 }] }, actives: [{ type: 2, permission_name: 'active', threshold: 1, operations: '7fff1fc0033e0300000000000000000000000000000000000000000000000000', keys: [{ address: OWNER, weight: 1 }] }] }, type_url: 'type.googleapis.com/protocol.AccountPermissionUpdateContract' } }],
    ref_block_bytes: '000a', ref_block_hash: '1122334455667788', expiration: now + 60_000, timestamp: now,
  };
  const tx = { visible: false, raw_data };
  const pb = utils.transaction.txJsonToPb(tx);
  tx.raw_data_hex = utils.transaction.txPbToRawDataHex(pb).toLowerCase();
  tx.txID = utils.transaction.txPbToTxID(pb).replace(/^0x/, '').toLowerCase();
  return tx;
}

test('should return a canonical permission update without undefined-valued fields after extending the signing window', async () => {
  const built = nodeBuiltPermissionUpdate();
  const server = http.createServer((_req, res) => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(built)));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const chain = createChain({ host: `http://127.0.0.1:${server.address().port}`, expectedChainId: 1, retryDelaysMs: [] });
    const tx = await chain.buildPermissionUpdate({ owner_address: OWNER, visible: false }, 300_000);
    assert.ok(tx.raw_data.expiration > built.raw_data.expiration);
    assert.equal(utils.transaction.txCheck(tx), true);
    assert.deepEqual(Object.keys(tx.raw_data).filter((key) => tx.raw_data[key] === undefined), []);
    assert.doesNotThrow(() => canonical(tx.raw_data));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
