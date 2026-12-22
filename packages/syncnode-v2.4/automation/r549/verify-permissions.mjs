/** R5.49 step 1: HTTP reads only. No workflow, signer or TronWeb instance. */
import { createRequire } from 'node:module';
import { fetchNileAccount } from '../r548/nile.mjs';
import { NILE_GENESIS, NILE_ORIGIN } from '../../../sync-node-nile-orchestrator/src/constants.mjs';
import {
  accountPermissionSnapshot, businessPermissionTarget, permissionDiff, contractTypesOfBitmap,
} from '../../../sync-node-tron/scripts/native-permission-core.mjs';

const require = createRequire(new URL('../../../sync-node-tron/package.json', import.meta.url));
const { TronWeb } = require('tronweb');
const fail = code => { throw Object.assign(new Error(code), { code }); };
const CODES = new Set(['INVALID_CONFIG', 'INVALID_NODE', 'READ_ONLY_VIOLATION', 'NODE_REQUEST_FAILED',
  'NODE_TIMEOUT', 'WRONG_NETWORK', 'INVALID_ACCOUNT', 'INVALID_PERMISSIONS']);

function hex(address) {
  if (typeof address !== 'string' || !TronWeb.isAddress(address)) fail('INVALID_CONFIG');
  return TronWeb.address.toHex(address).toLowerCase();
}

/** Only two fixed RPC routes and bodies can reach the existing HTTP provider. */
export function createReadOnlyFetch({ fullHost, ownerHex, timeoutMs = 10000, fetchImpl = globalThis.fetch }) {
  return async (url, options = {}) => {
    const allowed = new Map([
      [`${fullHost}/wallet/getblockbynum`, { num: 0 }],
      [`${fullHost}/wallet/getaccount`, { address: ownerHex, visible: false }],
    ]);
    if (!allowed.has(url) || options.method !== 'POST'
      || options.body !== JSON.stringify(allowed.get(url))) fail('READ_ONLY_VIOLATION');
    const controller = new AbortController();
    let timer;
    try {
      return await Promise.race([
        (async () => {
          const response = await fetchImpl(url, {
            method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: options.body, redirect: 'error', signal: controller.signal,
          });
          if (!response.ok) fail('NODE_REQUEST_FAILED');
          const data = await response.json();
          if (!data || typeof data !== 'object' || Array.isArray(data) || data.Error || data.error) fail('NODE_REQUEST_FAILED');
          // Consume the response under the deadline, including its body; never return arbitrary error text.
          return { ok: true, json: async () => data };
        })(),
        new Promise((_, reject) => {
          timer = setTimeout(() => {
            reject(Object.assign(new Error('NODE_TIMEOUT'), { code: 'NODE_TIMEOUT' }));
            controller.abort();
          }, timeoutMs);
        }),
      ]);
    } catch (error) {
      fail(CODES.has(error?.code) ? error.code : 'NODE_REQUEST_FAILED');
    } finally { clearTimeout(timer); }
  };
}

export async function verifyPermissions({ owner, signer, fullHost = NILE_ORIGIN, timeoutMs = 10000 } = {},
  { fetchImpl = globalThis.fetch } = {}) {
  const evidence = {
    schemaVersion: 1, phase: 'R5.49_STEP_1', startedAt: new Date().toISOString(),
    network: { expected: 'nile', node: null, expectedGenesis: NILE_GENESIS, observedGenesis: null },
    accountAddress: null, permissionId: 3, expected: null, permissions: null,
    checks: {}, ok: false, errors: [], readOnly: true, broadcastEnabled: false,
    PRODUCTION_E2E_SUCCESS: false,
  };
  try {
    const ownerHex = hex(owner), signerHex = hex(signer);
    if (ownerHex === signerHex || !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60000) fail('INVALID_CONFIG');
    let node;
    try { node = new URL(fullHost); } catch { fail('INVALID_NODE'); }
    // No credentials, query tokens, custom paths or redirect targets enter requests/evidence.
    if (node.protocol !== 'https:' || node.username || node.password || node.search || node.hash || node.pathname !== '/') fail('INVALID_NODE');
    const endpoint = node.origin;
    evidence.network.node = endpoint;
    evidence.accountAddress = { base58: TronWeb.address.fromHex(ownerHex), hex41: ownerHex };
    const target = { ...businessPermissionTarget(signerHex), id: 3 };
    evidence.expected = { owner: { id: 0, type: 'Owner', threshold: 1, keys: [{ hex41: ownerHex, weight: 1 }] }, active3: target };
    const read = createReadOnlyFetch({ fullHost: endpoint, ownerHex, timeoutMs, fetchImpl });
    const genesis = await (await read(`${endpoint}/wallet/getblockbynum`, { method: 'POST', body: JSON.stringify({ num: 0 }) })).json();
    evidence.network.observedGenesis = /^[a-f0-9]{64}$/i.test(genesis.blockID || '') ? genesis.blockID.toLowerCase() : null;
    evidence.checks.nileGenesis = evidence.network.observedGenesis === NILE_GENESIS;
    if (!evidence.checks.nileGenesis) fail('WRONG_NETWORK');
    const account = (await fetchNileAccount(ownerHex, { fullHost: endpoint, fetchImpl: read })).raw;
    evidence.checks.accountAddress = typeof account.address === 'string' && account.address.toLowerCase() === ownerHex;
    if (!evidence.checks.accountAddress) fail('INVALID_ACCOUNT');
    // Do not synthesize missing permissions from defaults in an independent proof.
    if (!account.owner_permission || !Array.isArray(account.active_permission)) fail('INVALID_PERMISSIONS');
    let snapshot;
    try {
      snapshot = accountPermissionSnapshot(account, ownerHex);
      const all = [snapshot.owner, ...snapshot.actives, ...(snapshot.witness ? [snapshot.witness] : [])];
      for (const p of all) {
        if (!p.keys.length || new Set(p.keys.map(k => k.hex41)).size !== p.keys.length
          || !Number.isSafeInteger(p.id) || !Number.isSafeInteger(p.threshold)
          || p.keys.reduce((sum, k) => sum + BigInt(k.weight), 0n) < BigInt(p.threshold)) fail('INVALID_PERMISSIONS');
        if (p.type === 'Active') p.contractTypes = contractTypesOfBitmap(p.operations);
      }
      if (new Set(snapshot.actives.map(p => p.id)).size !== snapshot.actives.length
        || snapshot.actives.length > 8 || snapshot.actives.some(p => p.id < 2 || p.type !== 'Active')) fail('INVALID_PERMISSIONS');
    } catch { fail('INVALID_PERMISSIONS'); }
    evidence.permissions = snapshot;
    const active = snapshot.actives.find(p => p.id === 3);
    evidence.checks.owner = snapshot.owner.id === 0 && snapshot.owner.type === 'Owner'
      && snapshot.owner.threshold === 1 && snapshot.owner.keys.length === 1
      && snapshot.owner.keys[0].hex41 === ownerHex && snapshot.owner.keys[0].weight === 1;
    evidence.checks.active3Present = Boolean(active);
    evidence.checks.active3Matches = Boolean(active && permissionDiff(active, target).length === 0);
    evidence.checks.signerHasNoOtherAuthority = ![snapshot.owner, snapshot.witness,
      ...snapshot.actives.filter(p => p.id !== 3)].filter(Boolean).some(p => p.keys.some(k => k.hex41 === signerHex));
    for (const [check, ok] of Object.entries(evidence.checks)) if (!ok) evidence.errors.push({ code: 'PERMISSION_MISMATCH', check });
    evidence.ok = Object.values(evidence.checks).every(Boolean);
  } catch (error) {
    evidence.errors.push({ code: CODES.has(error?.code) ? error.code : 'VERIFICATION_FAILED' });
  }
  evidence.completedAt = new Date().toISOString();
  return evidence;
}
