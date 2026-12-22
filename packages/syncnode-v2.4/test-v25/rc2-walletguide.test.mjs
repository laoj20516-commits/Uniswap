import assert from 'node:assert/strict';
import test from 'node:test';
import { createWalletGuide, filterWalletGuide } from '../server/rc2-walletguide.mjs';

const nile = 'tron:0xcd8690dc';
const data = [
  {id:'evm-only', name:'EVM Only', chains:['eip155:1']},
  {id:'listed-tronlink', name:'TronLink', chains:[nile]},
  {id:'test-a', name:'Synthetic Wallet', chains:[nile], mobile_link:'ignored'},
  {id:'test-b', name:'Synthetic Wallet', chains:[nile]},
];

test('WalletGuide filters TRON, deduplicates and omits directory links', () => {
  assert.deepEqual(filterWalletGuide(data), [
    {id:'tronlink', name:'TronLink', source:'curated_entry'},
    {id:'test-a', name:'Synthetic Wallet', source:'walletguide', chains:[nile]}
  ]);
});

test('WalletGuide is opt-in, coalesces refreshes and expires stale results', async () => {
  const requests = [];
  let time = 0, offline = false;
  const fetcher = async (url, options) => {
    requests.push([url, options]);
    if (offline) throw new Error('fixture');
    return {ok:true, json:async () => ({data})};
  };
  assert.equal((await createWalletGuide(null, {fetcher})()).status, 'disabled');
  const load = createWalletGuide('a'.repeat(32), {fetcher, now:() => time});
  const [a, b] = await Promise.all([load(), load()]);
  assert.equal(a.status, 'live');
  assert.deepEqual(a, b);
  assert.equal(requests.length, 1);
  assert.equal(requests[0][0].origin, 'https://api.web3modal.org');
  assert.ok(requests[0][0].searchParams.get('chains').includes(nile));
  assert.equal(requests[0][1].redirect, 'error');
  assert.equal((await load()).status, 'cached');
  time = 301000;
  offline = true;
  assert.equal((await load()).status, 'stale');
  time = 3600001;
  assert.equal((await load()).status, 'unavailable');
});
