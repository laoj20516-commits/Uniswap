// Local Nile signer page server. Builds and checks unsigned CreateSmartContract transactions and
// operator execute() calls; the injected TronLink wallet in the page signs and broadcasts. /owner
// runs the delivered wallet-client.mjs for the Policy owner (verify, approve, activate); /owner-v3
// runs the V3 one-transaction createAndActivate for a V3 manifest (nile-v3.mjs prepare). Loopback
// only, Nile only. Never reads private keys. Broadcasting stays disabled unless started with
// --enable-broadcast. execute() is bound to the Spender in <config>.verified.json (default
// nile-config.local.json, override with --config <path>).
import crypto from 'node:crypto';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as ethers from 'ethers';
import { TronWeb } from 'tronweb';
import { DEPLOY_OPTIONS, NILE } from './nile-deploy-core.mjs';
import {
  NILE_HOST,
  apiHeaders,
  appendActionLog,
  appendRecord,
  artifacts,
  assertNile,
  assertNoOpenAction,
  buildCall,
  buildDeployment,
  chainStatus,
  post,
  readActionLog,
  readLog,
  reproduction,
  root,
  runtimeCodeHash,
  simulateCall,
  validRecord,
} from './nile-deploy-chain.mjs';
import { policyValues } from './nile-v3-core.mjs';

const argv = process.argv.slice(2);
const portIndex = argv.indexOf('--port');
const PORT = portIndex >= 0 ? Number(argv[portIndex + 1]) : 8773;
if (!Number.isInteger(PORT) || PORT < 1024 || PORT > 65535) throw Error('--port must be 1024-65535');
const HOST = '127.0.0.1';
const ORIGIN = `http://${HOST}:${PORT}`;
const broadcastEnabled = argv.includes('--enable-broadcast');
const configIndex = argv.indexOf('--config');
const configPath = path.resolve(root, configIndex >= 0 ? argv[configIndex + 1] : 'nile-config.local.json');
const verifiedPath = configPath.replace(/\.json$/, '.verified.json');
const here = path.dirname(fileURLToPath(import.meta.url));

const abiOf = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8')).abi;
const spenderIface = new ethers.Interface(abiOf('build-tvm/Permit2PolicySpender.json'));
const tokenIface = new ethers.Interface(abiOf('build-tvm/NileMockUSDT.json'));
const permit2Iface = new ethers.Interface(abiOf('verification/Permit2.evm.json'));
const factoryV3Iface = new ethers.Interface(abiOf('build-tvm-v3/Permit2PolicyFactoryV3.json'));
const hex41 = (a) => TronWeb.address.toHex(a).toLowerCase();
const evm = (a) => '0x' + hex41(a).slice(2);
const base58 = (evmAddress) => TronWeb.address.fromHex('41' + evmAddress.slice(2).toLowerCase());

// Only a manifest whose Spender passed runtime and registration checks enables execute().
function loadManifest() {
  if (!fs.existsSync(verifiedPath)) return null;
  const v = JSON.parse(fs.readFileSync(verifiedPath, 'utf8'));
  if (v.chainId !== NILE.chainId || !TronWeb.isAddress(v.spender) || !/^0x[0-9a-f]{64}$/.test(v.spenderRuntimeHash ?? '') || !/^0x[0-9a-f]{64}$/.test(v.policyHash ?? '')) return null;
  return v;
}
function requireManifest() {
  const v = loadManifest();
  if (!v) throw Error(`No verified Spender manifest at ${path.basename(verifiedPath)}`);
  return v;
}
const callFeeLimit = (v) => v.feeLimit ?? DEPLOY_OPTIONS.feeLimit;

function publicPolicy(v) {
  if (!v) return null;
  const p = v.policy;
  return {
    spender: v.spender, owner: p.owner, operator: p.operator, treasury: p.treasury, token: p.token,
    maxPerOperation: p.maxPerOperation, maxPerDay: p.maxPerDay, lifetimeBudget: p.lifetimeBudget,
    validAfter: p.validAfter, expiration: p.expiration, policyId: p.policyId,
    executeAmount: String(v.executeAmount ?? p.maxPerOperation), feeLimit: callFeeLimit(v),
  };
}

async function policyState() {
  const v = requireManifest();
  const p = v.policy;
  const read = async (target, iface, method, args = []) => (await simulateCall(p.operator, target, iface, method, args)).result;
  const block = await post('wallet/getnowblock', {});
  const now = Math.floor(block.block_header.raw_data.timestamp / 1000);
  const day = Math.floor(now / 86400);
  // A V3 Spender exists only after the owner's createAndActivate.
  const created = v.version !== 3 || (await runtimeCodeHash(v.spender)) !== null;
  const [state] = created ? await read(v.spender, spenderIface, 'state') : [null];
  const [paused] = created ? await read(v.spender, spenderIface, 'paused') : [false];
  const [totalSpent] = created ? await read(v.spender, spenderIface, 'totalSpent') : [0n];
  const [spentToday] = created ? await read(v.spender, spenderIface, 'spentPerDay', [day]) : [0n];
  const [scopedAmount, scopedExpiration] = await read(v.permit2, permit2Iface, 'allowance', [evm(p.owner), evm(p.token), evm(v.spender)]);
  const [baseAllowance] = await read(p.token, tokenIface, 'allowance', [evm(p.owner), evm(v.permit2)]);
  const [ownerBalance] = await read(p.token, tokenIface, 'balanceOf', [evm(p.owner)]);
  const [treasuryBalance] = await read(p.token, tokenIface, 'balanceOf', [evm(p.treasury)]);
  const states = ['WAITING', 'ACTIVE', 'REVOKED'];
  return {
    chainTimeUtc: new Date(now * 1000).toISOString(),
    state: created ? states[Number(state)] ?? String(state) : 'NOT_CREATED',
    paused,
    totalSpent: totalSpent.toString(),
    lifetimeRemaining: (BigInt(p.lifetimeBudget) - totalSpent).toString(),
    spentTodayUtc: spentToday.toString(),
    todayRemaining: (BigInt(p.maxPerDay) - spentToday).toString(),
    permit2ScopedAllowance: scopedAmount.toString(),
    permit2ScopedExpiration: scopedExpiration.toString(),
    tokenAllowanceToPermit2: baseAllowance.toString(),
    ownerBalance: ownerBalance.toString(),
    treasuryBalance: treasuryBalance.toString(),
  };
}

async function buildExecute(operator, amountText) {
  const v = requireManifest();
  if (!TronWeb.isAddress(operator) || operator !== v.policy.operator) throw Error('Connected wallet is not the Policy operator');
  if (!/^[1-9][0-9]{0,30}$/.test(amountText ?? '')) throw Error('amount must be a positive integer in base units');
  const amount = BigInt(amountText);
  if (amount > BigInt(v.policy.maxPerOperation)) throw Error('amount exceeds maxPerOperation');
  await assertNile();
  if ((await runtimeCodeHash(v.spender)) !== v.spenderRuntimeHash) throw Error('Spender code differs from the verified manifest');
  await assertNoOpenAction('execute', v.policy.policyId, { repeatable: true });
  const sim = await simulateCall(operator, v.spender, spenderIface, 'execute', [amount]);
  const feeLimit = callFeeLimit(v);
  const tx = await buildCall({ signer: operator, target: v.spender, data: sim.data, feeLimit, extendForReview: true });
  return {
    tx,
    summary: {
      action: 'execute', operator, spender: v.spender, treasury: v.policy.treasury, amount: amount.toString(),
      simulatedEnergy: sim.energyUsed, feeLimitSun: feeLimit, txID: tx.txID, expiration: tx.raw_data.expiration,
    },
  };
}

const HEX41 = /^41[0-9a-f]{40}$/;
function recordExecute(body) {
  const v = requireManifest();
  if (!['signed', 'broadcast'].includes(body.stage) || !/^[0-9a-f]{64}$/.test(body.txID) || !HEX41.test(body.ownerHex41) || !HEX41.test(body.targetHex41)
    || body.ownerHex41 !== hex41(v.policy.operator) || body.targetHex41 !== hex41(v.spender) || !Number.isSafeInteger(body.expiration)) {
    throw Error('Invalid execute record');
  }
  appendActionLog(v.policy.policyId, {
    action: 'execute', txID: body.txID, signer: v.policy.operator, target: v.spender, expiration: body.expiration, stage: body.stage,
    response: body.stage === 'broadcast' ? JSON.stringify(body.response ?? null).slice(0, 2000) : undefined,
  });
}

// V3: the owner's single transaction creates the Spender (CREATE2), applies the Permit2 signature and
// activates. Token, amount, expiration and spender come from the manifest; the page supplies only the
// nonce, sigDeadline and signature it used, and the call is simulated from the owner before building.
const UINT = /^[0-9]{1,20}$/;
async function buildCreateAndActivate(body) {
  const v = requireManifest();
  if (v.version !== 3) throw Error('Not a V3 manifest; start the server with a V3 --config');
  const p = v.policy;
  const { nonce, sigDeadline } = body?.permit ?? {};
  if (!/^0x[0-9a-fA-F]{130}$/.test(body?.signature ?? '')) throw Error('signature must be 65 bytes of hex');
  if (!UINT.test(String(nonce)) || BigInt(nonce) >= 1n << 48n) throw Error('Invalid permit nonce');
  if (!UINT.test(String(sigDeadline)) || BigInt(sigDeadline) > BigInt(p.activationDeadline)) throw Error('sigDeadline must not exceed activationDeadline');
  await assertNile();
  for (const [a, h, label] of [[v.factory, v.factoryRuntimeHash, 'Factory'], [v.permit2, v.permit2RuntimeHash, 'Permit2'], [p.token, v.tokenRuntimeHash, 'Token']]) {
    if ((await runtimeCodeHash(a)) !== h) throw Error(`${label} code differs from the verified manifest`);
  }
  const existing = await runtimeCodeHash(v.spender);
  if (existing !== null && existing !== v.spenderRuntimeHash) throw Error('Predicted Spender address holds unexpected code');
  await assertNoOpenAction('v3-activate', p.policyId);
  const permitTuple = [[evm(p.token), String(p.lifetimeBudget), String(p.expiration), String(nonce)], evm(v.spender), String(sigDeadline)];
  const sim = await simulateCall(p.owner, v.factory, factoryV3Iface, 'createAndActivate', [policyValues(p, evm), permitTuple, body.signature]);
  if (base58(sim.result[0]) !== v.spender) throw Error(`Simulation returned Spender ${base58(sim.result[0])}, manifest has ${v.spender}`);
  const feeLimit = callFeeLimit(v);
  const tx = await buildCall({ signer: p.owner, target: v.factory, data: sim.data, feeLimit, extendForReview: true });
  return {
    tx,
    summary: {
      action: 'createAndActivate', owner: p.owner, factory: v.factory, spender: v.spender, spenderExisted: existing !== null,
      simulatedEnergy: sim.energyUsed, feeLimitSun: feeLimit, txID: tx.txID, expiration: tx.raw_data.expiration,
    },
  };
}
function recordV3Activate(body) {
  const v = requireManifest();
  if (v.version !== 3 || !['signed', 'broadcast'].includes(body.stage) || !/^[0-9a-f]{64}$/.test(body.txID) || body.ownerHex41 !== hex41(v.policy.owner)
    || body.targetHex41 !== hex41(v.factory) || !Number.isSafeInteger(body.expiration)) {
    throw Error('Invalid v3-activate record');
  }
  appendActionLog(v.policy.policyId, {
    action: 'v3-activate', txID: body.txID, signer: v.policy.owner, target: v.factory, spender: v.spender, expiration: body.expiration, stage: body.stage, via: 'TronLink',
    response: body.stage === 'broadcast' ? JSON.stringify(body.response ?? null).slice(0, 2000) : undefined,
  });
}

// Owner-side records come from chain history: wallet-client sends through TronLink, so there is no
// pre-broadcast txID to record.
const OWNER_ACTIONS = {
  [tokenIface.getFunction('approve').selector]: 'approve',
  [spenderIface.getFunction('permitAndActivate').selector]: 'activate',
  [spenderIface.getFunction('activateByOwner').selector]: 'activate',
  [factoryV3Iface.getFunction('createAndActivate').selector]: 'v3-activate',
};
const norm41 = (a) => (/^41[0-9a-fA-F]{40}$/.test(a ?? '') ? a.toLowerCase() : hex41(a));
async function ownerActivity(sinceMs) {
  const v = requireManifest();
  const p = v.policy;
  const r = await fetch(`${NILE_HOST}/v1/accounts/${p.owner}/transactions?only_from=true&limit=20&min_timestamp=${sinceMs}`, { headers: apiHeaders, signal: AbortSignal.timeout(30000) });
  if (r.status === 429) throw Error('account history rate limited by TronGrid (HTTP 429); retry later');
  if (!r.ok) throw Error(`account history HTTP ${r.status}`);
  const { data = [] } = await r.json();
  const targets = new Set([hex41(p.token), hex41(v.spender), hex41(v.factory)]);
  const known = new Set(readActionLog().filter((e) => e.policyId === p.policyId).map((e) => e.txID));
  const transactions = [];
  for (const tx of data) {
    const c = tx.raw_data?.contract?.[0];
    const value = c?.parameter?.value;
    if (c?.type !== 'TriggerSmartContract' || norm41(value.owner_address) !== hex41(p.owner) || !targets.has(norm41(value.contract_address))) continue;
    const action = OWNER_ACTIONS['0x' + String(value.data).slice(0, 8).toLowerCase()] ?? 'other';
    const receipt = await chainStatus(tx.txID);
    if (action !== 'other' && !known.has(tx.txID)) {
      appendActionLog(p.policyId, { action, txID: tx.txID, signer: p.owner, target: TronWeb.address.fromHex(norm41(value.contract_address)), expiration: tx.raw_data.expiration, stage: 'wallet-client', via: 'TronLink' });
    }
    const { contractAddress, ...rest } = receipt;
    transactions.push({ action, txID: tx.txID, target: TronWeb.address.fromHex(norm41(value.contract_address)), ...rest });
  }
  return { transactions };
}

const staticRoutes = {
  '/': ['nile-deploy.html', 'text/html; charset=utf-8'],
  '/owner': ['nile-owner.html', 'text/html; charset=utf-8'],
  '/nile-deploy.mjs': ['nile-deploy.mjs', 'text/javascript; charset=utf-8'],
  '/nile-owner.mjs': ['nile-owner.mjs', 'text/javascript; charset=utf-8'],
  '/owner-v3': ['nile-owner-v3.html', 'text/html; charset=utf-8'],
  '/nile-owner-v3.mjs': ['nile-owner-v3.mjs', 'text/javascript; charset=utf-8'],
  '/nile-v3-core.mjs': ['nile-v3-core.mjs', 'text/javascript; charset=utf-8'],
  '/wallet-client.mjs': ['wallet-client.mjs', 'text/javascript; charset=utf-8'],
  '/nile-deploy-core.mjs': ['nile-deploy-core.mjs', 'text/javascript; charset=utf-8'],
  '/imtoken-probe-core.mjs': ['imtoken-probe-core.mjs', 'text/javascript; charset=utf-8'],
  '/vendor/ethers.umd.min.js': [path.join('..', 'node_modules', 'ethers', 'dist', 'ethers.umd.min.js'), 'text/javascript; charset=utf-8'],
  '/vendor/ethers-shim.mjs': ['ethers-shim.mjs', 'text/javascript; charset=utf-8'],
};
// The owner page's only inline script is its import map; allow exactly that text by hash.
const OWNER_IMPORT_MAP = '{"imports":{"ethers":"/vendor/ethers-shim.mjs"}}';
const importMapHash = crypto.createHash('sha256').update(OWNER_IMPORT_MAP).digest('base64');
const csp = (scriptSrc) => `default-src 'self'; script-src ${scriptSrc}; style-src 'self' 'unsafe-inline'; connect-src *; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;
const securityHeaders = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  // connect-src stays open because the TronLink-injected tronWeb issues its own node requests from this page.
  'Content-Security-Policy': csp("'self'"),
};
const ownerPageHeaders = { ...securityHeaders, 'Content-Security-Policy': csp(`'self' 'sha256-${importMapHash}'`) };
function sendJson(res, status, body) {
  res.writeHead(status, { ...securityHeaders, 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(body));
}
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(Error('Body too large')); req.destroy(); } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', ORIGIN);
  console.log(new Date().toISOString(), req.method, url.pathname);
  try {
    if (req.headers.host !== `${HOST}:${PORT}`) return sendJson(res, 421, { error: 'Unexpected Host header' });
    if (req.method === 'POST' && url.pathname === '/record') {
      if (req.headers.origin !== ORIGIN || !String(req.headers['content-type']).startsWith('application/json')) return sendJson(res, 403, { error: 'Forbidden' });
      const body = JSON.parse(await readBody(req, 8192));
      if (body?.kind === 'execute') {
        recordExecute(body);
      } else if (body?.kind === 'v3-activate') {
        recordV3Activate(body);
      } else {
        if (!validRecord(body)) return sendJson(res, 400, { error: 'Invalid record' });
        appendRecord(body);
      }
      console.log('recorded', body.stage, body.kind, body.txID);
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === 'POST' && url.pathname === '/build-create-and-activate') {
      if (req.headers.origin !== ORIGIN || !String(req.headers['content-type']).startsWith('application/json')) return sendJson(res, 403, { error: 'Forbidden' });
      return sendJson(res, 200, await buildCreateAndActivate(JSON.parse(await readBody(req, 4096))));
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405, { Allow: 'GET, HEAD, POST' }).end();
    if (url.pathname === '/config.json') return sendJson(res, 200, { broadcastEnabled, nile: NILE, deployOptions: DEPLOY_OPTIONS, policy: publicPolicy(loadManifest()) });
    if (url.pathname === '/reproduction.json') return sendJson(res, 200, reproduction);
    if (url.pathname.startsWith('/artifact/')) {
      const a = artifacts[url.pathname.slice('/artifact/'.length)];
      return a ? sendJson(res, 200, a) : sendJson(res, 404, { error: 'Unknown artifact' });
    }
    if (url.pathname === '/attempts') {
      const v = loadManifest();
      return sendJson(res, 200, { deployments: readLog(), executions: v ? readActionLog().filter((e) => e.action === 'execute' && e.policyId === v.policy.policyId) : [] });
    }
    if (url.pathname === '/build') {
      const { tx, summary } = await buildDeployment(url.searchParams.get('kind'), url.searchParams.get('owner'), url.searchParams.get('token') || undefined);
      return sendJson(res, 200, { tx, summary });
    }
    if (url.pathname === '/build-execute') return sendJson(res, 200, await buildExecute(url.searchParams.get('operator'), url.searchParams.get('amount')));
    if (url.pathname === '/policy-state') return sendJson(res, 200, await policyState());
    if (url.pathname === '/owner-config.json') {
      return sendJson(res, 200, {
        broadcastEnabled,
        manifest: requireManifest(),
        abis: {
          factory: abiOf('build-tvm/Permit2PolicyFactory.json'),
          factoryV3: abiOf('build-tvm-v3/Permit2PolicyFactoryV3.json'),
          spenderV3: abiOf('build-tvm-v3/Permit2PolicySpenderV3.json'),
          spender: abiOf('build-tvm/Permit2PolicySpender.json'),
          token: abiOf('build-tvm/NileMockUSDT.json'),
          permit2: abiOf('verification/Permit2.evm.json'),
        },
      });
    }
    if (url.pathname === '/owner-activity') {
      const since = Number(url.searchParams.get('since'));
      if (!Number.isSafeInteger(since) || since < 0) return sendJson(res, 400, { error: 'Invalid since' });
      return sendJson(res, 200, await ownerActivity(since));
    }
    if (url.pathname === '/receipt') {
      const txID = url.searchParams.get('txID') ?? '';
      if (!/^[0-9a-f]{64}$/.test(txID)) return sendJson(res, 400, { error: 'Invalid txID' });
      return sendJson(res, 200, await chainStatus(txID));
    }
    const route = staticRoutes[url.pathname];
    if (!route) return res.writeHead(404).end();
    const body = fs.readFileSync(path.join(here, route[0]));
    res.writeHead(200, { ...(url.pathname === '/owner' || url.pathname === '/owner-v3' ? ownerPageHeaders : securityHeaders), 'Content-Type': route[1] });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch (e) {
    sendJson(res, 500, { error: e?.message ?? String(e) });
  }
});

server.listen(PORT, HOST, () => console.log(`Nile signer on ${ORIGIN}/ (broadcast ${broadcastEnabled ? 'ENABLED' : 'disabled'}; execute manifest ${loadManifest() ? path.basename(verifiedPath) : 'missing'})`));
