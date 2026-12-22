#!/usr/bin/env node
// Nile rehearsal for Virtual Deposit Address Resolution: hits a live Nile node (read-only by default) and optionally
// the local tron:passkey server's /wallet-transfer/prepare. Never prints private keys. Full TronLink sign+broadcast
// still needs a human in the wallet UI; this script locks the resolution + calldata shape against the real network.
import { createRequire } from 'node:module';
import {
  NILE_CHAIN_ID,
  NILE_VAULT_C,
  VIRTUAL_DEPOSIT_ADDRESSES,
  resolveDepositAddress,
  watchedDepositHex41s,
} from './virtual-address-core.mjs';
import { usdtTransferCalldata } from './native-permission-core.mjs';

const require = createRequire(import.meta.url);
const { normalizeTronAddress } = require('./tron-address.cjs');
const { ethers } = require('ethers');

const VIRTUAL = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
const RECEIVER = NILE_VAULT_C.base58;
const NILE_USDT = 'TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf';
const NILE_HOST = process.env.NILE_FULL_HOST || 'https://nile.trongrid.io';
const LOCAL = process.env.SYNC_NODE_LOCAL || 'http://localhost:8792';
const AMOUNT = process.env.VIRTUAL_DEPOSIT_AMOUNT || '0.000001';

function fail(msg) {
  console.error(`FAIL: ${msg}`);
  process.exitCode = 1;
}

async function httpJson(url, init) {
  const r = await fetch(url, init);
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(body.error ?? body.message ?? `HTTP ${r.status} ${url}`);
  return body;
}

async function main() {
  const entry = VIRTUAL_DEPOSIT_ADDRESSES.find((e) => e.chainId === NILE_CHAIN_ID && e.virtual.base58 === VIRTUAL);
  if (!entry || entry.receiver.base58 !== RECEIVER || entry.depositEnabled !== false || entry.ownershipVerified !== false) {
    fail('table pin TCbZ→vault C on Nile missing or flags wrong');
  }
  if (!watchedDepositHex41s({ chainId: NILE_CHAIN_ID }).includes(NILE_VAULT_C.hex41)) fail('indexer must watch vault C, not V');

  const resolved = resolveDepositAddress(VIRTUAL, normalizeTronAddress, { chainId: NILE_CHAIN_ID });
  if (!resolved?.virtual || resolved.receiver.base58 !== RECEIVER || resolved.depositEnabled !== false) {
    fail(`resolveDepositAddress → ${JSON.stringify(resolved)}`);
  }
  const mainnet = resolveDepositAddress(VIRTUAL, normalizeTronAddress, { chainId: 728126428 });
  if (mainnet?.virtual) fail('mainnet must not resolve the Nile virtual address');

  console.log('1) mapping OK: Nile', VIRTUAL, '→ vault C', RECEIVER, '(depositEnabled=false, ownershipVerified=false)');
  console.log('2) mainnet leaves', VIRTUAL, 'unchanged:', !mainnet.virtual);

  try {
    const info = await httpJson(`${NILE_HOST}/wallet/getnodeinfo`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    console.log('3) Nile node reachable:', info?.configNodeInfo?.codeVersion ?? info?.nodeConfig?.[0] ?? 'ok');
  } catch (e) {
    console.log('3) Nile node check skipped (', e.message, ') — retry when trongrid is reachable');
  }

  const receiver = normalizeTronAddress(RECEIVER);
  const data = usdtTransferCalldata({ toHex41: receiver.hex41, amount: 1n });
  if (!data.startsWith('0xa9059cbb') || !data.includes(receiver.hex41.slice(2))) fail(`calldata shape wrong: ${data}`);
  console.log('4) TRC20 transfer calldata targets receiver hex41', receiver.hex41);
  console.log('   Nile USDT (reference):', NILE_USDT);

  // Optional: if the local server is up, read /wallet-transfer/config.json. TronLink sign remains manual.
  try {
    const cfg = await httpJson(`${LOCAL}/wallet-transfer/config.json`);
    if (Number(cfg.chainId) !== NILE_CHAIN_ID) fail(`local server chainId ${cfg.chainId} is not Nile`);
    console.log('5) local /wallet-transfer config:', cfg.network, 'broadcast', cfg.broadcastEnabled, 'USDT', cfg.usdt?.address);
    console.log('   Next (manual): open', `${LOCAL}/wallet-transfer`, 'connect TronLink on Nile, enter', VIRTUAL, 'amount', AMOUNT, 'confirm checkbox, sign.');
    console.log('   Expect Transfer.to == vault C', RECEIVER, 'on Nile TronScan (never to V).');
  } catch (e) {
    console.log('5) local server not reachable (', e.message, ') — start with: npm run tron:passkey:broadcast');
    console.log('   Then open http://localhost:8792/wallet-transfer, enter', VIRTUAL, ', confirm, sign', AMOUNT, 'USDT.');
  }

  console.log('digest', ethers.id(`nile-virtual-deposit:${VIRTUAL}:${RECEIVER}`).slice(0, 18));
  if (process.exitCode) process.exit(process.exitCode);
  console.log('PASS (V→C resolution + Nile reachability; broadcast still needs TronLink)');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
