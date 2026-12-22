import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { parseCapabilityEvidence } from '../src/wallet/pinned-evidence.mjs';

const source = JSON.parse(await readFile(
  new URL('../evidence/TronLink-4.11.2-nile.capabilities.json', import.meta.url), 'utf8',
));

test('preserves the four historical capability classifications', () => {
  const parsed = parseCapabilityEvidence(source);
  const counts = {};
  for (const { status } of Object.values(parsed.entry.capabilities)) {
    counts[status] = (counts[status] ?? 0) + 1;
  }
  assert.deepEqual(counts, { detected: 22, declared: 9, verified: 4, 'absent-layer': 14 });
  assert.equal(parsed.realSignatureVerified, false);
});

for (const [name, mutate] of Object.entries({
  schema: doc => { doc.registry.schema = 2; },
  identity: doc => { doc.registry.entries[0].wallet.tronWebVersion = '6.5.2'; },
  discovery: doc => { doc.registry.entries[0].source = 'legacy'; },
  genesis: doc => { delete doc.network.genesis; },
  provenance: doc => { doc.provenance.verificationSource.probeSessionId = 'another-session'; },
  signingFlag: doc => { doc.realSignatureVerified = true; },
  signingStatus: doc => { doc.registry.entries[0].capabilities['tronWeb.trx.sign'].status = 'verified'; },
  absentAdapter: doc => { doc.registry.entries[0].capabilities['event.adapter.connect'].status = 'detected'; },
  verificationTimestamp: doc => { doc.registry.entries[0].capabilities['rpc.eth_requestAccounts'].verifiedAt++; },
  missingVerification: doc => { delete doc.registry.entries[0].capabilities['rpc.eth_requestAccounts']; },
})) {
  test('rejects invalid historical evidence: ' + name, () => {
    const doc = structuredClone(source);
    mutate(doc);
    assert.throws(() => parseCapabilityEvidence(doc));
  });
}

test('a fresh inspection for the same version does not inherit historical verification', () => {
  const parsed = parseCapabilityEvidence(source);
  const { wallet, network, key } = parsed.entry;
  const id = 'rpc.eth_requestAccounts';
  assert.equal(parsed.registry.status(key, id), 'verified');
  parsed.registry.record({
    schema: 1, wallet, source: 'tip6963', inspectedAt: Date.now(),
    capabilities: [{ id, detection: 'declared' }],
  }, { network });
  assert.equal(parsed.registry.status(key, id), 'declared');
  assert.deepEqual(parsed.registry.get(key).capabilities[id], { status: 'declared' });
});
