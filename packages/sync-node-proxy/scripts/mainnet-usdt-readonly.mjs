// Read-only TRON mainnet USDT compatibility check for the frozen Proxy -> SyncEngineV2 -> ops=C chain.
// Never signs, never broadcasts, reads no keys. Constant calls run against walletsolidity (solidified state).
// Simulation cannot prove a real transfer succeeds; it shows what the token returns and emits for the
// exact call shapes our contracts make, evaluated with the same acceptance predicates as the Solidity code.
//
//   node scripts/mainnet-usdt-readonly.mjs
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SIBLING = path.resolve(root, '..', 'sync-node-tron');
const { ethers } = require(path.join(SIBLING, 'node_modules', 'ethers'));
const { normalizeTronAddress } = require(path.join(SIBLING, 'scripts', 'tron-address.cjs'));

const HOST = 'https://api.trongrid.io';
const MAINNET_CHAIN_ID = 0x2b6653dc;
const USDT = normalizeTronAddress('TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t');
const TOPIC_TRANSFER = ethers.id('Transfer(address,address,uint256)').slice(2);
const TOPIC_APPROVAL = ethers.id('Approval(address,address,uint256)').slice(2);
const TOPIC_SYNCED = ethers.id('Synced(address,address,address,uint256)').slice(2);
const MAX_CANDIDATES = 50;

for (const a of process.argv.slice(2)) {
  console.error(a === '--execute' ? 'REFUSED: this script is read-only; --execute is not supported' : 'REFUSED: unknown argument ' + a);
  process.exit(2);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function request(method, endpoint, body) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await sleep(400 * (attempt + 1));
    const r = await fetch(`${HOST}/${endpoint}`, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    if (r.status === 429 || r.status >= 500) continue;
    if (!r.ok) throw Error(`${endpoint} HTTP ${r.status}`);
    return r.json();
  }
  throw Error(`${endpoint}: rate-limited / unavailable after retries`);
}
const post = (ep, body) => request('POST', ep, body);
const get = (ep) => request('GET', ep);

const strip0x = (h) => String(h ?? '').replace(/^0x/i, '').toLowerCase();
const word = (h) => strip0x(h).padStart(64, '0');
const hex41FromEvm = (h) => '41' + strip0x(h).padStart(40, '0');
const uint = (h) => BigInt('0x' + (strip0x(h) || '0'));

// Mirrors SyncEngineV2.sync and SyncNodeMultiSigVault._callToken: empty accepted; else exactly 32 bytes == 1.
function strictReturnAccepts(retHex) {
  const r = strip0x(retHex);
  if (r.length === 0) return true;
  return r.length === 64 && uint(r) === 1n;
}

async function solidCall(ownerHex41, selector, param) {
  const r = await post('walletsolidity/triggerconstantcontract', {
    owner_address: ownerHex41,
    contract_address: USDT.hex41,
    function_selector: selector,
    parameter: param,
    visible: false,
  });
  if (r?.result?.result !== true || !Array.isArray(r.constant_result)) {
    throw Error(`${selector} constant call failed: ${JSON.stringify(r?.result ?? r).slice(0, 200)}`);
  }
  return r;
}
async function simulate(ownerHex41, selector, param) {
  return post('wallet/triggerconstantcontract', {
    owner_address: ownerHex41,
    contract_address: USDT.hex41,
    function_selector: selector,
    parameter: param,
    visible: false,
  });
}
const decodeString = (h) => ethers.AbiCoder.defaultAbiCoder().decode(['string'], '0x' + strip0x(h))[0];

const checks = [];
const findings = [];
function check(name, pass, detail = null) {
  checks.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
  if (!pass) throw Error('Check failed: ' + name + (detail ? ` (${detail})` : ''));
}
function finding(severity, title, detail) {
  findings.push({ severity, title, detail });
  console.log(`${severity}  ${title}  — ${detail}`);
}

try {
  console.log('READ-ONLY TRON mainnet USDT check — no keys, no signing, nothing broadcast.');

  const g = await post('wallet/getblockbynum', { num: 0 });
  check('node is TRON mainnet', Number.parseInt(strip0x(g?.blockID).slice(-8), 16) === MAINNET_CHAIN_ID, strip0x(g?.blockID));
  const solid = await post('walletsolidity/getnowblock', {});
  const solidHead = { height: Number(solid?.block_header?.raw_data?.number), blockId: strip0x(solid?.blockID) };
  check('solid head readable', Number.isSafeInteger(solidHead.height) && /^[0-9a-f]{64}$/.test(solidHead.blockId), `#${solidHead.height}`);

  // 1. Contract identity + ABI
  const info = await post('wallet/getcontractinfo', { value: USDT.hex41, visible: false });
  const sc = info?.smart_contract ?? {};
  const runtime = strip0x(info?.runtimecode);
  check('USDT has runtime code', runtime.length > 0, `${runtime.length / 2} bytes`);
  const runtimeSha256 = createHash('sha256').update(Buffer.from(runtime, 'hex')).digest('hex');
  const runtimeKeccak = strip0x(ethers.keccak256('0x' + runtime));
  check('contract name is TetherToken', sc.name === 'TetherToken', sc.name);
  const entries = sc.abi?.entrys ?? [];
  const fn = (name, inputs) =>
    entries.find((e) => e.type === 'Function' && e.name === name && (e.inputs ?? []).map((i) => i.type).join(',') === inputs);
  for (const [name, inputs, out] of [
    ['balanceOf', 'address', 'uint256'],
    ['allowance', 'address,address', 'uint256'],
    ['approve', 'address,uint256', 'bool'],
    ['transferFrom', 'address,address,uint256', 'bool'],
    ['transfer', 'address,uint256', 'bool'],
    ['decimals', '', 'uint8'],
  ]) {
    const e = fn(name, inputs);
    check(`ABI declares ${name}(${inputs}) -> ${out}`, !!e && (e.outputs ?? []).map((o) => o.type).join(',') === out);
  }
  const ev = (name) => entries.find((e) => e.type === 'Event' && e.name === name);
  for (const name of ['Transfer', 'Approval']) {
    const e = ev(name);
    const indexed = (e?.inputs ?? []).map((i) => `${i.type}${i.indexed ? ' indexed' : ''}`).join(',');
    check(`ABI event ${name}(address indexed,address indexed,uint256)`, indexed === 'address indexed,address indexed,uint256', indexed);
  }

  // 2. Solidified state that affects SyncEngineV2's exact-delta check
  const usdtOwner = hex41FromEvm((await solidCall(USDT.hex41, 'owner()', '')).constant_result[0].slice(24));
  const read = async (sel, param = '') => (await solidCall(usdtOwner, sel, param)).constant_result[0];
  const state = {
    name: decodeString(await read('name()')),
    symbol: decodeString(await read('symbol()')),
    decimals: Number(uint(await read('decimals()'))),
    totalSupply: uint(await read('totalSupply()')).toString(),
    paused: uint(await read('paused()')) !== 0n,
    deprecated: uint(await read('deprecated()')) !== 0n,
    upgradedAddress: strip0x(await read('upgradedAddress()')).slice(24),
    basisPointsRate: uint(await read('basisPointsRate()')).toString(),
    maximumFee: uint(await read('maximumFee()')).toString(),
    owner: normalizeTronAddress(usdtOwner).base58,
  };
  console.log('state ' + JSON.stringify(state));
  check('decimals() == 6 (same as TEST-USDT)', state.decimals === 6, String(state.decimals));
  check('not paused', state.paused === false);
  check('not deprecated (no forwarding to upgradedAddress)', state.deprecated === false && /^0+$/.test(state.upgradedAddress));
  check('transfer fee is zero now (basisPointsRate == 0 && maximumFee == 0)', state.basisPointsRate === '0' && state.maximumFee === '0');
  finding(
    'RISK',
    'USDT owner can enable a transfer fee (setParams) or pause/blacklist',
    'With fee > 0, ops receives amount - fee and SyncEngineV2 reverts BalanceMismatch (fail-closed, no silent loss). Paused or blacklisted source/ops also reverts.',
  );

  // 3. transferFrom as SyncEngineV2 makes it: spender = Proxy (msg.sender at token under delegatecall)
  const evs = await get(`v1/contracts/${USDT.base58}/events?event_name=Approval&only_confirmed=true&limit=${MAX_CANDIDATES}`);
  let pair = null;
  for (const e of evs?.data ?? []) {
    const o = strip0x(e?.result?.owner), s = strip0x(e?.result?.spender);
    if (!/^[0-9a-f]{40}$/.test(o) || !/^[0-9a-f]{40}$/.test(s) || o === s) continue;
    const al = uint((await solidCall(hex41FromEvm(s), 'allowance(address,address)', word(o) + word(s))).constant_result[0]);
    const bal = uint((await solidCall(hex41FromEvm(s), 'balanceOf(address)', word(o))).constant_result[0]);
    const blackO = uint((await solidCall(hex41FromEvm(s), 'isBlackListed(address)', word(o))).constant_result[0]);
    if (al >= 1n && bal >= 1n && blackO === 0n) {
      pair = { owner: hex41FromEvm(o), spender: hex41FromEvm(s), allowance: al.toString(), balance: bal.toString() };
      break;
    }
  }
  check('found a live (owner, spender) pair with allowance ≥ 1 and balance ≥ 1 (solidified)', !!pair, pair ? `${normalizeTronAddress(pair.owner).base58} -> ${normalizeTronAddress(pair.spender).base58}` : 'none');
  const ownerW = word(pair.owner.slice(2)), spenderW = word(pair.spender.slice(2));

  const tf = await simulate(pair.spender, 'transferFrom(address,address,uint256)', ownerW + spenderW + word('1'));
  const tfRet = strip0x(tf?.constant_result?.[0]);
  check('transferFrom(owner, to, 1) simulates without revert', tf?.result?.result === true, `energy ${tf?.energy_used}`);
  check('transferFrom returns exactly 32 bytes == 1', tfRet.length === 64 && uint(tfRet) === 1n, tfRet);
  check('SyncEngineV2 strict return predicate ACCEPTS transferFrom result', strictReturnAccepts(tfRet));
  const tfLogs = tf?.logs ?? [];
  check(
    'transferFrom emits exactly one Transfer(owner, to, 1) from USDT and nothing else',
    tfLogs.length === 1 &&
      strip0x(tfLogs[0].address) === USDT.hex41.slice(2) &&
      strip0x(tfLogs[0].topics?.[0]) === TOPIC_TRANSFER &&
      strip0x(tfLogs[0].topics?.[1]) === ownerW &&
      strip0x(tfLogs[0].topics?.[2]) === spenderW &&
      uint(tfLogs[0].data) === 1n,
    `${tfLogs.length} log(s)`,
  );

  // 4. approve shape V -> Proxy
  const apNon0 = await simulate(pair.owner, 'approve(address,uint256)', spenderW + word('5'));
  check('approve(spender, 5) over a non-zero allowance does not revert and returns true', apNon0?.result?.result === true && strictReturnAccepts(apNon0?.constant_result?.[0]) && uint(apNon0.constant_result[0]) === 1n);
  const ap0 = await simulate(pair.owner, 'approve(address,uint256)', spenderW + word('0'));
  check('approve(spender, 0) returns true', ap0?.result?.result === true && uint(ap0?.constant_result?.[0]) === 1n, `energy ${ap0?.energy_used}`);
  const apLog = (apNon0?.logs ?? [])[0];
  check('approve emits Approval with the standard topic0', strip0x(apLog?.topics?.[0]) === TOPIC_APPROVAL);

  // 5. transfer shape used by SyncNodeMultiSigVault._push (vault C payouts)
  const tr = await simulate(pair.owner, 'transfer(address,uint256)', spenderW + word('1'));
  const trRet = strip0x(tr?.constant_result?.[0]);
  check('transfer(to, 1) simulates without revert', tr?.result?.result === true, `energy ${tr?.energy_used}`);
  const trLogs = tr?.logs ?? [];
  check('transfer still emits Transfer(owner, to, 1) (the move happens)', trLogs.length === 1 && strip0x(trLogs[0].topics?.[0]) === TOPIC_TRANSFER && uint(trLogs[0].data) === 1n);
  const transferReturnsFalse = trRet.length === 64 && uint(trRet) === 0n;
  console.log(`note  transfer return data = ${trRet}`);

  // 6. Historical confirmation on solidified chain: a real direct transfer's contractResult
  let historical = null;
  const txs = await get(`v1/contracts/${USDT.base58}/transactions?only_confirmed=true&limit=50`);
  for (const t of txs?.data ?? []) {
    const d = strip0x(t?.raw_data?.contract?.[0]?.parameter?.value?.data);
    if (!d.startsWith('a9059cbb') || t?.ret?.[0]?.contractRet !== 'SUCCESS') continue;
    const ti = await post('walletsolidity/gettransactioninfobyid', { value: t.txID });
    if (ti?.receipt?.result !== 'SUCCESS') continue;
    historical = {
      txID: t.txID,
      blockNumber: ti.blockNumber,
      contractResult: strip0x(ti.contractResult?.[0]),
      transferLogs: (ti.log ?? []).filter((l) => strip0x(l.topics?.[0]) === TOPIC_TRANSFER).length,
    };
    break;
  }
  check('found a solidified SUCCESS direct transfer() tx', !!historical, historical?.txID);
  check(
    'on-chain: successful transfer() returned 32 bytes == 0 (false) and still emitted Transfer',
    historical.contractResult.length === 64 && uint(historical.contractResult) === 0n && historical.transferLogs >= 1,
    `block #${historical.blockNumber} contractResult ${historical.contractResult}`,
  );
  if (transferReturnsFalse) {
    finding(
      'BLOCKER',
      'SyncNodeMultiSigVault (C) payouts are incompatible with real USDT',
      'USDT transfer() succeeds but returns false; vault _push -> _callToken reverts TokenReturnedFalse on non-empty != 1. ' +
        'executeBatch is the only outflow, so real USDT swept into the current vault C design could not be paid out. ' +
        'The Proxy -> SyncEngineV2 sweep itself is unaffected (it uses transferFrom only).',
    );
  }

  const testVsReal = [
    { item: 'decimals', test: 6, real: state.decimals },
    { item: 'transferFrom return', test: 'true (32B == 1)', real: `32B == ${uint(tfRet)}` },
    { item: 'transfer return', test: 'true (32B == 1)', real: `32B == ${uint(trRet)} (success, returns false)` },
    { item: 'approve non-zero -> non-zero', test: 'allowed', real: apNon0?.result?.result === true ? 'allowed' : 'reverts' },
    { item: 'transfer fee', test: 'none', real: `basisPointsRate ${state.basisPointsRate}, maximumFee ${state.maximumFee} (owner-adjustable)` },
    { item: 'pause / blacklist / deprecate', test: 'none', real: 'present (owner-controlled)' },
    { item: 'MAX_UINT allowance', test: 'not decremented', real: 'not observed in this read-only run' },
    { item: 'Transfer topic0', test: TOPIC_TRANSFER, real: TOPIC_TRANSFER },
  ];

  const evidence = {
    package: 'sync-node-proxy',
    kind: 'mainnet-usdt-readonly-compatibility',
    readOnly: true,
    broadcast: false,
    keysRead: false,
    network: 'tron-mainnet',
    solidHead,
    token: { base58: USDT.base58, hex41: USDT.hex41, name: sc.name, originAddress: sc.origin_address ? normalizeTronAddress(sc.origin_address).base58 : null, consumeUserResourcePercent: sc.consume_user_resource_percent ?? null, codeHash: sc.code_hash ?? null, runtimeBytes: runtime.length / 2, runtimeSha256, runtimeKeccak },
    state,
    simulationPair: { owner: normalizeTronAddress(pair.owner).base58, spender: normalizeTronAddress(pair.spender).base58, allowance: pair.allowance, balance: pair.balance },
    simulations: {
      transferFrom: { ret: tfRet, energy: tf?.energy_used ?? null, logs: tfLogs },
      approveNonZero: { ret: strip0x(apNon0?.constant_result?.[0]), result: apNon0?.result ?? null },
      approveZero: { ret: strip0x(ap0?.constant_result?.[0]), energy: ap0?.energy_used ?? null },
      transfer: { ret: trRet, energy: tr?.energy_used ?? null, logs: trLogs },
    },
    historicalTransfer: historical,
    topics: { Transfer: TOPIC_TRANSFER, Approval: TOPIC_APPROVAL, Synced: TOPIC_SYNCED },
    verdict: {
      proxyEngineSweep: 'COMPATIBLE_IN_SIMULATION',
      vaultCPayout: transferReturnsFalse ? 'INCOMPATIBLE' : 'COMPATIBLE_IN_SIMULATION',
      notProven: ['real mainnet transfer via Proxy', 'fee/pause/blacklist changes by USDT owner', 'energy cost on mainnet for Proxy.sync'],
    },
    testVsReal,
    checks,
    findings,
    writtenAt: new Date().toISOString(),
  };
  const out = path.join(root, 'cache', 'mainnet-usdt-readonly.local.json');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(evidence, null, 2) + '\n');
  console.log(`\nRead-only check complete. Evidence: ${path.relative(root, out)}`);
} catch (e) {
  console.error('\nSTOPPED: ' + (e?.message ?? String(e)));
  process.exitCode = 1;
}
