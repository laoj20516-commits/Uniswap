// Node access shared by the Nile governance service, the deployer CLI and the TRE rehearsal.
// The same code path talks to Nile (https://nile.trongrid.io) or a loopback TRE; the chain id is
// checked from the genesis block before anything is built.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chainIdFromGenesisBlockId } from './gov-core.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');
const { TronWeb, utils: tronUtils } = require('tronweb');

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const NILE_HOST = 'https://nile.trongrid.io';
export const IMPLEMENTATION_SLOT = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
export const INITIALIZABLE_SLOT = '0xf0c57e16840df040f15088dc2f81fe391c3923bec73e23a9662efc9c229c6a00';
export const ARTIFACT_NAMES = Object.freeze(['DataNode', 'SyncEngineV2', 'SyncEngineV3', 'SyncNodeFactory', 'TimelockController', 'SyncNodeMultisig', 'TRC1967Proxy']);
export const BUILD_DIR = path.join(root, 'build-tvm');
export const FROZEN_BUILDS_DIR = path.join(root, 'build-tvm-frozen');
/**
 * Build ids from before content addressing. Each names exactly one frozen snapshot and the input hash of that
 * snapshot; these ids never resolve to build-tvm, whatever build-tvm currently holds.
 */
export const PINNED_BUILDS = Object.freeze({
  // Nile governed stack and multisig (manifests without `buildId`).
  '0.8.25-paris': Object.freeze({ dir: 'tv_0.8.25-paris', inputHash: '0xbe38866df5dc68417df27ee978134176f55e1da7666876cf5174d1b975b4c8a2' }),
  // Nile SyncAccountFactory TDQDJcQw1zNwGqakUkbmGx83zeS3hYj8Zv / SyncAccount v1 TVhRXuU22VWdbx9kVc2hys6an7T9GuFeZP.
  '0.8.26-cancun-ir': Object.freeze({ dir: 'tv_0.8.26-cancun-ir', inputHash: '0xf8f746075f80e908c396d0a511ed878e0a8e7cbabf1ff0d21ae92081722ff2e3' }),
});
/** Build of every deployment whose manifest or state file predates `buildId` (Nile governed stack and multisig). */
export const LEGACY_BUILD_ID = '0.8.25-paris';

/** JSON with object keys sorted at every level and no whitespace. */
export function canonicalJson(value) {
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  if (value !== null && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map((k) => JSON.stringify(k) + ':' + canonicalJson(value[k])).join(',') + '}';
  }
  if (value === undefined) throw Error('canonicalJson: undefined is not JSON');
  return JSON.stringify(value);
}

/** sha256 of the canonical standard JSON input: every source (dependencies included) plus all compiler settings. */
export function inputHashOf(standardInput) {
  return ethers.sha256(ethers.toUtf8Bytes(canonicalJson(standardInput)));
}

/**
 * "0.8.26-cancun-ir-<12 hex of inputHash>". A pinned pre-content-addressing id is returned only when both its
 * compiler settings and its input hash match.
 */
export function buildIdOf(compiler, inputHash) {
  const version = String(compiler?.version ?? '').split('+')[0];
  if (!/^\d+\.\d+\.\d+$/.test(version) || typeof compiler.evmVersion !== 'string') throw Error('compiler.json lacks version / evmVersion');
  if (!/^0x[0-9a-f]{64}$/.test(String(inputHash))) throw Error('inputHash must be a 32-byte 0x hex');
  const base = `${version}-${compiler.evmVersion}${compiler.viaIR ? '-ir' : ''}`;
  return PINNED_BUILDS[base]?.inputHash === inputHash ? base : `${base}-${inputHash.slice(2, 14)}`;
}

const readJsonIn = (dir, file) => {
  const p = path.join(dir, file);
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null;
};

/** Build id of a build directory, recomputed from its compiler.json and standard-input.json. */
export function buildIdOfDir(dir) {
  const compiler = readJsonIn(dir, 'compiler.json');
  const input = readJsonIn(dir, 'standard-input.json');
  if (!compiler || !input) return null;
  return buildIdOf(compiler, inputHashOf(input));
}

export function currentBuildId() {
  const id = buildIdOfDir(BUILD_DIR);
  if (!id) throw Error('Missing build-tvm/compiler.json or standard-input.json; run compile:tvm first');
  return id;
}

function checkSnapshotSums(dir) {
  const sums = readJsonIn(dir, 'SHA256SUMS.json');
  if (!sums) throw Error(`${path.relative(root, dir)} has no SHA256SUMS.json`);
  for (const [file, sum] of Object.entries(sums)) {
    if (ethers.sha256(fs.readFileSync(path.join(dir, file))).slice(2) !== sum) throw Error(`${path.relative(root, dir)}/${file} does not match SHA256SUMS.json`);
  }
}

/**
 * Directory holding `buildId`. Pinned ids resolve only to their snapshot (sums and input hash checked); any other
 * id resolves to build-tvm when build-tvm recomputes to it, else to build-tvm-frozen/tv_<id> (sums and id checked).
 */
export function buildDir(buildId) {
  const pinned = PINNED_BUILDS[buildId];
  if (pinned) {
    const dir = path.join(FROZEN_BUILDS_DIR, pinned.dir);
    if (!readJsonIn(dir, 'compiler.json')) throw Error(`Build ${buildId} is neither build-tvm nor a snapshot under build-tvm-frozen/`);
    checkSnapshotSums(dir);
    if (inputHashOf(readJsonIn(dir, 'standard-input.json')) !== pinned.inputHash) throw Error(`${pinned.dir}/standard-input.json is not the pinned input of ${buildId}`);
    return dir;
  }
  if (buildIdOfDir(BUILD_DIR) === buildId) return BUILD_DIR;
  const dir = path.join(FROZEN_BUILDS_DIR, 'tv_' + buildId);
  if (!readJsonIn(dir, 'compiler.json')) throw Error(`Build ${buildId} is neither build-tvm nor a snapshot under build-tvm-frozen/`);
  checkSnapshotSums(dir);
  if (buildIdOfDir(dir) !== buildId) throw Error(`build-tvm-frozen/tv_${buildId} recomputes to ${buildIdOfDir(dir)}`);
  return dir;
}

/** Artifacts of one TVM build; `buildId` (non-enumerable) names it. Defaults to the current build-tvm. */
export function loadArtifacts(buildId = currentBuildId()) {
  const dir = buildDir(buildId);
  const out = {};
  for (const name of ARTIFACT_NAMES) {
    const a = JSON.parse(fs.readFileSync(path.join(dir, name + '.json'), 'utf8'));
    out[name] = { abi: a.abi, bytecode: a.evm.bytecode.object, runtime: a.evm.deployedBytecode?.object ?? null, iface: new ethers.Interface(a.abi) };
  }
  return Object.defineProperty(out, 'buildId', { value: buildId });
}

/** Build a deployment was made with: its manifest's `buildId`, else its resumable state file's, else the current build. */
export function deploymentBuildId({ manifestFile = null, stateFile = null }) {
  for (const file of [manifestFile, stateFile]) {
    if (file && fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8')).buildId ?? LEGACY_BUILD_ID;
  }
  return currentBuildId();
}

export function errorInterface(artifacts) {
  const seen = new Map();
  for (const a of Object.values(artifacts)) for (const f of a.iface.fragments) if (f.type === 'error') seen.set(f.format('sighash'), f.format('full'));
  return new ethers.Interface([...seen.values()]);
}

/** Reads one variable from a dotenv file without loading the rest into process.env. */
export function readEnvValue(file, name) {
  if (!fs.existsSync(file)) return null;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && m[1] === name) return m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return null;
}

const utf8 = (hex) => {
  try {
    return Buffer.from(String(hex), 'hex').toString('utf8');
  } catch {
    return String(hex);
  }
};

export function revertReason(hex, iface) {
  const data = hex ? '0x' + String(hex).replace(/^0x/, '') : '0x';
  if (data.startsWith('0x08c379a0')) {
    try {
      return ethers.AbiCoder.defaultAbiCoder().decode(['string'], '0x' + data.slice(10))[0];
    } catch {
      return data;
    }
  }
  if (iface && data.length >= 10) {
    try {
      const e = iface.parseError(data);
      if (e) return e.name + '(' + e.args.map(String).join(',') + ')';
    } catch {
      /* unknown selector */
    }
  }
  return data === '0x' ? 'no data' : data;
}

/** Broadcasting may already have reached the node when the connection drops, so it is sent exactly once. */
const NO_RETRY_ENDPOINTS = new Set(['wallet/broadcasttransaction']);
const NETWORK_RETRY_DELAYS_MS = [400, 1500];
const PUBLIC_NILE_HOSTS = Object.freeze(['https://nile.trongrid.io', 'https://api.nileex.io']);

function normalizeHost(value) {
  return typeof value === 'string' ? value.trim().replace(/\/$/, '') : '';
}

function isPublicNileHost(value) {
  return PUBLIC_NILE_HOSTS.includes(normalizeHost(value));
}

/** Public Nile reads may fail over; loopback / TRE hosts must not. */
export function resolveNileRpcHosts(primary, extra = []) {
  const first = normalizeHost(primary);
  const hosts = first ? [first] : [];
  for (const h of extra) {
    const n = normalizeHost(h);
    if (n && !hosts.includes(n)) hosts.push(n);
  }
  if (isPublicNileHost(first)) {
    for (const h of PUBLIC_NILE_HOSTS) {
      if (!hosts.includes(h)) hosts.push(h);
    }
  }
  return hosts;
}

/** Connection-level failure code (undici `fetch failed`), or null for anything else (timeouts, HTTP errors, bugs). */
export function networkErrorCode(e) {
  if (!(e instanceof TypeError) || e.message !== 'fetch failed') return null;
  return String(e.cause?.code ?? e.cause?.name ?? 'FETCH_FAILED');
}

/**
 * @param {{
 *   host: string,
 *   hosts?: string[],
 *   expectedChainId: number,
 *   headers?: Record<string,string>,
 *   errors?: ethers.Interface,
 *   retryDelaysMs?: number[],
 *   genesisCacheMs?: number,
 * }} opts
 */
export function createChain({
  host: primaryHost,
  hosts: extraHosts = [],
  expectedChainId,
  headers = {},
  errors = null,
  retryDelaysMs = NETWORK_RETRY_DELAYS_MS,
  genesisCacheMs = 60_000,
}) {
  const hosts = resolveNileRpcHosts(primaryHost, extraHosts);
  if (!hosts.length) throw Error('Nile RPC host required');
  let host = hosts[0];
  let tron = new TronWeb({ fullHost: host, headers });
  let genesisCache = { chainId: null, at: 0 };

  function stickHost(next) {
    if (next === host) return;
    host = next;
    tron = new TronWeb({ fullHost: host, headers });
  }

  async function send(endpoint, body) {
    const noRetry = NO_RETRY_ENDPOINTS.has(endpoint);
    const sequence = noRetry ? [host] : [host, ...hosts.filter((h) => h !== host)];
    let last = null;
    for (let hIndex = 0; hIndex < sequence.length; hIndex++) {
      const candidate = sequence[hIndex];
      const delays = noRetry || hIndex > 0 ? [] : retryDelaysMs;
      const attempts = delays.length + 1;
      for (let i = 1; i <= attempts; i++) {
        try {
          const response = await fetch(`${candidate}/${endpoint}`, {
            method: body === undefined ? 'GET' : 'POST',
            headers: body === undefined ? headers : { 'content-type': 'application/json', ...headers },
            body: body === undefined ? undefined : JSON.stringify(body),
            signal: AbortSignal.timeout(30_000),
          });
          stickHost(candidate);
          return response;
        } catch (e) {
          const code = networkErrorCode(e);
          if (code === null) throw e;
          last = Error(
            `${endpoint}: network error ${code} talking to ${candidate}${attempts > 1 && i >= attempts ? ` (after ${attempts} attempts)` : ''}`,
            { cause: e },
          );
          if (i < attempts) await new Promise((resolve) => setTimeout(resolve, delays[i - 1]));
        }
      }
    }
    throw last || Error(`${endpoint}: network error talking to ${host}`);
  }

  async function http(endpoint, body) {
    const r = await send(endpoint, body);
    if (r.status === 429) throw Error(`${endpoint}: rate limited (HTTP 429); retry later`);
    if (!r.ok) throw Error(`${endpoint} HTTP ${r.status}`);
    const text = await r.text();
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  }

  async function assertChain() {
    const nowMs = Date.now();
    if (genesisCache.chainId != null && genesisCacheMs > 0 && nowMs - genesisCache.at < genesisCacheMs) {
      return genesisCache.chainId;
    }
    const genesis = await http('wallet/getblockbynum', { num: 0 });
    const chainId = chainIdFromGenesisBlockId(genesis?.blockID);
    if (chainId !== expectedChainId) throw Error(`Node chain id ${chainId} is not the expected ${expectedChainId}`);
    genesisCache = { chainId, at: nowMs };
    return chainId;
  }

  async function latestBlock() {
    const b = await http('wallet/getnowblock', {});
    return { number: Number(b?.block_header?.raw_data?.number ?? -1), timestampMs: Number(b?.block_header?.raw_data?.timestamp ?? 0) };
  }

  async function chainParameter(key) {
    const p = await http('wallet/getchainparameters', {});
    const v = (p?.chainParameter ?? []).find((x) => x.key === key)?.value;
    return v === undefined ? null : Number(v);
  }

  /** Constant call / simulation from `fromHex41`. Never throws on revert; returns { ok, reason }. */
  async function simulate(fromHex41, targetHex41, iface, method, params = []) {
    const data = iface.encodeFunctionData(method, params);
    const r = await http('wallet/triggerconstantcontract', { owner_address: fromHex41, contract_address: targetHex41, data: data.slice(2), visible: false });
    const ok = r?.result?.result === true && r?.transaction?.ret?.[0]?.ret !== 'FAILED';
    const raw = r?.constant_result?.[0] ?? '';
    if (!ok) return { ok: false, data, reason: revertReason(raw, errors ?? iface) || (r?.result?.message ? utf8(r.result.message) : 'unknown'), energy: r?.energy_used ?? null };
    return { ok: true, data, result: iface.decodeFunctionResult(method, '0x' + raw), energy: r?.energy_used ?? null };
  }

  async function view(targetHex41, iface, method, params = []) {
    const s = await simulate(targetHex41, targetHex41, iface, method, params);
    if (!s.ok) throw Error(`${method} view failed: ${s.reason}`);
    return s.result.length === 1 ? s.result[0] : s.result;
  }

  async function runtimeCode(hex41) {
    const r = await http('jsonrpc', { jsonrpc: '2.0', id: 1, method: 'eth_getCode', params: ['0x' + hex41.slice(2), 'latest'] });
    if (!r?.result || r.result === '0x') return null;
    return String(r.result).toLowerCase();
  }

  async function runtimeHash(hex41) {
    const code = await runtimeCode(hex41);
    return code === null ? null : ethers.keccak256(code);
  }

  async function storageAt(hex41, slot) {
    const r = await http('jsonrpc', { jsonrpc: '2.0', id: 1, method: 'eth_getStorageAt', params: ['0x' + hex41.slice(2), slot, 'latest'] });
    if (typeof r?.result !== 'string') throw Error('eth_getStorageAt unavailable');
    return r.result;
  }

  async function getAccount(hex41) {
    return http('wallet/getaccount', { address: hex41, visible: false });
  }

  async function signWeight(tx) {
    return http('wallet/getsignweight', tx);
  }

  async function chainStatus(txID) {
    const info = await http('wallet/gettransactioninfobyid', { value: txID });
    if (info?.id) {
      const failed = info.result === 'FAILED' || (info.receipt?.result && info.receipt.result !== 'SUCCESS');
      return {
        status: failed ? 'FAILED' : 'SUCCESS',
        blockNumber: info.blockNumber ?? null,
        receiptResult: info.receipt?.result ?? null,
        resMessage: info.resMessage ? utf8(info.resMessage) : null,
        revert: failed ? revertReason(info.contractResult?.[0], errors) : null,
        contractHex41: info.contract_address ? String(info.contract_address).toLowerCase() : null,
        energy: info.receipt?.energy_usage_total ?? 0,
        feeSun: info.fee ?? 0,
      };
    }
    const tx = await http('wallet/gettransactionbyid', { value: txID });
    return { status: tx?.txID ? 'PENDING' : 'NOT_FOUND' };
  }

  /**
   * Sends a signed transaction exactly once; never retries. result: true = accepted, false = refused with a TRON
   * error code, null = unknown (transport error or a reply carrying neither result:true nor a code — the node may
   * still hold the transaction, so callers must keep the txID and resolve it from the chain).
   */
  async function broadcastOnce(signed) {
    try {
      const r = await http('wallet/broadcasttransaction', signed);
      if (r?.result === true) return { result: true, code: r?.code ?? null, message: r?.message ? utf8(r.message) : null };
      if (typeof r?.code === 'string' && r.code && r.code !== 'SUCCESS') {
        return { result: false, code: r.code, message: r?.message ? utf8(r.message) : null };
      }
      return { result: null, error: `broadcast reply has neither result:true nor an error code: ${JSON.stringify(r).slice(0, 200)}` };
    } catch (e) {
      return { result: null, error: e?.message ?? String(e) };
    }
  }

  /** Re-encodes `tx` locally so it expires exactly one signing window from now (Nile builds 60 s, TRE ~12 h). */
  async function extendForSigning(tx, windowMs) {
    const extension = Math.floor((Date.now() + windowMs - tx.raw_data.expiration) / 1000);
    let out = tx;
    if (extension !== 0) {
      out = await tron.transactionBuilder.extendExpiration(tx, extension, { txLocal: true });
      if (out.signature === undefined) delete out.signature;
      // The local rebuild writes absent optional fields (fee_limit, data) back as undefined-valued keys.
      for (const key of Object.keys(out.raw_data)) if (out.raw_data[key] === undefined) delete out.raw_data[key];
    }
    if (!tronUtils.transaction.txCheck(out)) throw Error('raw_data_hex does not encode raw_data');
    return out;
  }

  async function buildTrigger({ ownerHex41, targetHex41, data, feeLimit, permissionId = 0, windowMs = 0 }) {
    const body = { owner_address: ownerHex41, contract_address: targetHex41, data: data.slice(2), fee_limit: feeLimit, call_value: 0, visible: false };
    if (permissionId) body.Permission_id = permissionId;
    const r = await http('wallet/triggersmartcontract', body);
    if (!r?.result?.result || !r.transaction) throw Error('Node did not build the call: ' + JSON.stringify(r?.result ?? r).slice(0, 300));
    let tx = r.transaction;
    if (windowMs) tx = await extendForSigning(tx, windowMs);
    if ((tx.raw_data.contract[0].Permission_id ?? 0) !== permissionId) throw Error('Permission_id lost while building');
    return tx;
  }

  async function buildPermissionUpdate(body, windowMs) {
    const tx = await http('wallet/accountpermissionupdate', body);
    if (!tx?.txID) throw Error('Node did not build the permission update: ' + JSON.stringify(tx).slice(0, 300));
    return extendForSigning(tx, windowMs);
  }

  async function buildDeploy({ ownerHex41, name, abi, bytecode, parameter, feeLimit }) {
    const tx = await http('wallet/deploycontract', {
      owner_address: ownerHex41,
      abi: JSON.stringify(abi),
      bytecode,
      parameter,
      fee_limit: feeLimit,
      call_value: 0,
      consume_user_resource_percent: 100,
      origin_energy_limit: 10_000_000,
      name,
      visible: false,
    });
    if (!tx?.txID) throw Error(`${name}: node did not build the deployment: ${JSON.stringify(tx).slice(0, 300)}`);
    const c = tx.raw_data?.contract ?? [];
    const v = c[0]?.parameter?.value ?? {};
    const problems = [];
    if (c.length !== 1 || c[0].type !== 'CreateSmartContract') problems.push('contract type');
    if (String(v.owner_address).toLowerCase() !== ownerHex41) problems.push('owner');
    if (String(v.new_contract?.bytecode).toLowerCase() !== (bytecode + parameter).toLowerCase()) problems.push('creation code');
    if ((v.new_contract?.call_value ?? 0) !== 0) problems.push('call_value');
    if (tx.raw_data?.data !== undefined) problems.push('memo');
    if (!tronUtils.transaction.txCheck(tx)) problems.push('raw_data_hex');
    if (problems.length) throw Error(`${name}: built deployment failed checks: ${problems.join(', ')}`);
    return tx;
  }

  return {
    get host() { return host; },
    get tron() { return tron; },
    http, assertChain, latestBlock, chainParameter, simulate, view, runtimeCode, runtimeHash, storageAt, getAccount,
    signWeight, chainStatus, broadcastOnce, buildTrigger, buildPermissionUpdate, buildDeploy,
  };
}

const immutableRanges = (refs) => Object.values(refs ?? {}).flat();

/** Runtime with every immutable slot (solc `immutableReferences`) zeroed, for comparing deployed code to an artifact. */
export function maskImmutables(runtimeHex, refs) {
  const hex = String(runtimeHex).replace(/^0x/i, '').toLowerCase().split('');
  for (const { start, length } of immutableRanges(refs)) {
    if (start < 0 || (start + length) * 2 > hex.length) throw Error('immutable reference outside the runtime');
    hex.fill('0', start * 2, (start + length) * 2);
  }
  return '0x' + hex.join('');
}

/** Distinct 32-byte values written into each immutable (by AST id); a well-formed deployment has one per id. */
export function immutableValues(runtimeHex, refs) {
  const hex = String(runtimeHex).replace(/^0x/i, '').toLowerCase();
  return Object.fromEntries(
    Object.entries(refs ?? {}).map(([id, ranges]) => [id, [...new Set(ranges.map(({ start, length }) => '0x' + hex.slice(start * 2, (start + length) * 2)))]]),
  );
}

export const toEvm = (hex41) => '0x' + hex41.slice(2);
export const hexToBase58 = (hex41) => TronWeb.address.fromHex(hex41);
