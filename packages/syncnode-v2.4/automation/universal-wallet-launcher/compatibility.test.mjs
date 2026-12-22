import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inspectMockSession} from './mock-session.mjs';
import {readFile} from 'node:fs/promises';

const address = 'TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf';
for (const [network, chain] of [['Mainnet', 'tron:0x2b6653dc'], ['Nile', 'tron:0xcd8690dc']]) {
  test(network + ' requests an isolated read-only fixture', async () => {
    const result = await inspectMockSession('imToken', network, {async connect(proposal) {
      assert.deepEqual(proposal, {optionalNamespaces: {tron: {chains: [chain], methods: [], events: []}}});
      return {namespaces: {tron: {accounts: [chain + ':' + address], methods: [], events: []}}};
    }});
    assert.deepEqual(result, {mode: 'SIMULATION_ONLY', outcome: 'APPROVED_FIXTURE', chain});
  });
}
test('mock approval rejects another network or extra signing scope', async () => {
  for (const [chain, methods] of [['tron:0xcd8690dc', []], ['tron:0x2b6653dc', ['tron_signMessage']]]) {
    const result = await inspectMockSession('imToken', 'Mainnet', {async connect() {
      return {namespaces: {tron: {accounts: [chain + ':' + address], events: [], methods}}};
    }});
    assert.equal(result.outcome, 'REJECTED_SCOPE');
  }
});
test('wallet directory keeps six HTTPS destinations in isolated tabs', async () => {
  const html = await readFile(new URL('./index.html', import.meta.url), 'utf8');
  const directory = html.split('aria-labelledby="directory-title"')[1].split('</section>')[0];
  const urls = [...directory.matchAll(/href="(https:[^"]+)" target="_blank" rel="noopener noreferrer"/g)];
  assert.equal(urls.length, 6);
  assert.equal(new URL(urls[0][1]).hostname, 'www.tronlink.app');
});
