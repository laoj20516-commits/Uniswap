// Nile node access shared by nile-deploy-server.mjs and nile-deploy-cli.mjs: building checked
// unsigned deployments, chain status, and the attempt log in cache/nile-deploy-log.jsonl.
// A new build for the same contract is refused until the previous attempt is known on chain as
// failed or has expired without landing.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as ethers from 'ethers';
import { TronWeb, utils as tronUtils } from 'tronweb';
import {
  DEPLOY_OPTIONS,
  KINDS,
  MAINNET_USDT,
  NILE,
  SIGNING_WINDOW_MS,
  chainIdFromGenesisBlockId,
  checkCallTx,
  checkDeployTx,
  expectedCreationCode,
  factoryConstructorArgs,
} from './nile-deploy-core.mjs';

export const NILE_HOST = 'https://nile.trongrid.io';
const here = path.dirname(fileURLToPath(import.meta.url));
export const root = path.resolve(here, '..');
const logFile = path.join(root, 'cache', 'nile-deploy-log.jsonl');
const actionLogFile = path.join(root, 'cache', 'nile-action-log.jsonl');

export const apiHeaders = process.env.TRONGRID_API_KEY ? { 'TRON-PRO-API-KEY': process.env.TRONGRID_API_KEY } : {};
export const tron = new TronWeb({ fullHost: NILE_HOST, headers: apiHeaders });

export async function post(endpoint, body) {
  const r = await fetch(`${NILE_HOST}/${endpoint}`, { method: 'POST', headers: { 'content-type': 'application/json', ...apiHeaders }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) });
  if (r.status === 429) throw Error(`${endpoint}: rate limited by TronGrid (HTTP 429); set TRONGRID_API_KEY or retry later`);
  if (!r.ok) throw Error(`${endpoint} HTTP ${r.status}`);
  return r.json();
}

// V3 is compiled separately (scripts/compile-tvm-v3.cjs) so the delivered build-tvm/ stays unchanged.
const ARTIFACT_DIRS = { Permit2PolicyFactoryV3: 'build-tvm-v3' };
export const artifacts = Object.fromEntries(Object.values(KINDS).map((name) => {
  const a = JSON.parse(fs.readFileSync(path.join(root, ARTIFACT_DIRS[name] ?? 'build-tvm', `${name}.json`), 'utf8'));
  return [name, { abi: a.abi, evm: { bytecode: { object: a.evm.bytecode.object } } }];
}));
export const reproduction = (() => {
  const r = JSON.parse(fs.readFileSync(path.join(root, 'verification', 'reproduction-nile.json'), 'utf8'));
  return { runtimeWithoutMetadataMatches: r.runtimeWithoutMetadataMatches, onChainRuntimeHash: r.onChainRuntimeHash };
})();

export function readLog() {
  if (!fs.existsSync(logFile)) return [];
  return fs.readFileSync(logFile, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
}

const HEX41 = /^41[0-9a-f]{40}$/;
export function validRecord(b) {
  return !!b && ['signed', 'broadcast'].includes(b.stage) && !!KINDS[b.kind] && HEX41.test(b.ownerHex41) && /^[0-9a-f]{64}$/.test(b.txID)
    && HEX41.test(b.expectedContractHex41) && Number.isSafeInteger(b.expiration);
}
export function appendRecord(b) {
  if (!validRecord(b)) throw Error('Invalid record');
  const entry = {
    at: new Date().toISOString(),
    stage: b.stage,
    kind: b.kind,
    ownerHex41: b.ownerHex41,
    txID: b.txID,
    expectedContract: TronWeb.address.fromHex(b.expectedContractHex41),
    expiration: b.expiration,
    response: b.stage === 'broadcast' ? JSON.stringify(b.response ?? null).slice(0, 2000) : undefined,
  };
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  fs.appendFileSync(logFile, JSON.stringify(entry) + '\n');
  return entry;
}

export async function assertNile() {
  const genesis = await post('wallet/getblockbynum', { num: 0 });
  if (chainIdFromGenesisBlockId(genesis.blockID) !== NILE.chainId) throw Error('Node is not Nile');
}

async function runtimeHash(base58) {
  const r = await tron.fullNode.request('jsonrpc', { jsonrpc: '2.0', id: 1, method: 'eth_getCode', params: ['0x' + TronWeb.address.toHex(base58).slice(2), 'latest'] }, 'post');
  if (!r.result || r.result === '0x') return null;
  return ethers.keccak256(r.result);
}

const utf8 = (hex) => {
  try { return Buffer.from(String(hex), 'hex').toString('utf8'); } catch { return String(hex); }
};

export async function chainStatus(txID) {
  const info = await post('wallet/gettransactioninfobyid', { value: txID });
  if (info && info.id) {
    return {
      status: info.receipt?.result === 'SUCCESS' ? 'SUCCESS' : 'FAILED',
      blockNumber: info.blockNumber,
      receiptResult: info.receipt?.result ?? null,
      resMessage: info.resMessage ? utf8(info.resMessage) : null,
      contractAddress: info.contract_address ? TronWeb.address.fromHex(info.contract_address) : null,
      energyUsageTotal: info.receipt?.energy_usage_total ?? 0,
      energyFeeSun: info.receipt?.energy_fee ?? 0,
      netUsage: info.receipt?.net_usage ?? 0,
      netFeeSun: info.receipt?.net_fee ?? 0,
      feeSun: info.fee ?? 0,
    };
  }
  const tx = await post('wallet/gettransactionbyid', { value: txID });
  return { status: tx && tx.txID ? 'PENDING' : 'NOT_FOUND' };
}

async function assertNoOpenAttempt(kind, ownerHex41) {
  const last = readLog().filter((e) => e.kind === kind && e.ownerHex41 === ownerHex41).at(-1);
  if (!last) return;
  const s = await chainStatus(last.txID);
  if (s.status === 'SUCCESS') throw Error(`${KINDS[kind]} already deployed by txID ${last.txID} at ${s.contractAddress}`);
  if (s.status === 'PENDING') throw Error(`Previous txID ${last.txID} is on the node but not yet in a block; check the chain before rebuilding`);
  if (s.status === 'NOT_FOUND' && Date.now() <= last.expiration + 60_000) throw Error(`Previous txID ${last.txID} has not expired yet; check the chain before rebuilding`);
}

const hex41Of = (a) => TronWeb.address.toHex(a).toLowerCase();

const PERMIT2_ERRORS = Object.fromEntries(['InvalidSignature()', 'InvalidSigner()', 'InvalidNonce()', 'SignatureExpired(uint256)', 'InvalidSignatureLength()', 'InvalidContractSignature()']
  .map((s) => [ethers.id(s).slice(2, 10), `Permit2 ${s}`]));
function revertReason(hex) {
  if (typeof hex === 'string' && hex.startsWith('08c379a0')) {
    try { return ethers.AbiCoder.defaultAbiCoder().decode(['string'], '0x' + hex.slice(8))[0]; } catch { /* fall through */ }
  }
  if (typeof hex === 'string' && PERMIT2_ERRORS[hex.slice(0, 8)]) return `${PERMIT2_ERRORS[hex.slice(0, 8)]} (${hex})`;
  return hex || 'no data';
}

// Read-only call or simulation from `from`; throws with the contract's revert reason.
export async function simulateCall(from, target, iface, method, params = []) {
  const data = iface.encodeFunctionData(method, params);
  const r = await post('wallet/triggerconstantcontract', { owner_address: hex41Of(from), contract_address: hex41Of(target), data: data.slice(2), visible: false });
  if (!r.result?.result || r.transaction?.ret?.[0]?.ret === 'FAILED') throw Error(`${method} would fail: ${revertReason(r.constant_result?.[0]) || r.result?.message || 'unknown'}`);
  return { data, energyUsed: r.energy_used ?? null, result: iface.decodeFunctionResult(method, '0x' + (r.constant_result?.[0] ?? '')) };
}

export async function runtimeCodeHash(base58) {
  return runtimeHash(base58);
}

export function readActionLog() {
  if (!fs.existsSync(actionLogFile)) return [];
  return fs.readFileSync(actionLogFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
}
export function appendActionLog(policyId, entry) {
  fs.mkdirSync(path.dirname(actionLogFile), { recursive: true });
  fs.appendFileSync(actionLogFile, JSON.stringify({ at: new Date().toISOString(), policyId, ...entry }) + '\n');
}

// One-shot actions refuse after SUCCESS; repeatable ones only wait for the previous outcome.
export async function assertNoOpenAction(name, policyId, { repeatable = false } = {}) {
  const last = readActionLog().filter((e) => e.action === name && e.policyId === policyId).at(-1);
  if (!last) return;
  const s = await chainStatus(last.txID);
  if (s.status === 'SUCCESS' && !repeatable) throw Error(`${name} already succeeded in txID ${last.txID}`);
  if (s.status === 'PENDING') throw Error(`Previous ${name} txID ${last.txID} is not yet in a block; check the chain first`);
  if (s.status === 'NOT_FOUND' && Date.now() <= last.expiration + 60_000) throw Error(`Previous ${name} txID ${last.txID} has not expired yet; check the chain first`);
  if (s.status === 'FAILED') console.log(`Note: previous ${name} txID ${last.txID} failed (${s.receiptResult}); this is a deliberate new attempt.`);
}

// The Nile test key from .env; never printed.
export function loadTestKey() {
  const envFile = path.join(root, '.env');
  if (!fs.existsSync(envFile)) throw Error('Missing .env with NILE_DEPLOYER_PRIVATE_KEY');
  process.loadEnvFile(envFile);
  const key = process.env.NILE_DEPLOYER_PRIVATE_KEY ?? '';
  if (!/^[0-9a-fA-F]{64}$/.test(key)) throw Error('NILE_DEPLOYER_PRIVATE_KEY must be 64 hex characters');
  return { key, address: TronWeb.address.fromPrivateKey(key) };
}

// Signs a checked unsigned call with the test key, records it, broadcasts once and polls the receipt.
// An unknown broadcast outcome is resolved by querying the chain, never by sending again.
export async function sendWithTestKey(key, tx, record, policyId) {
  const signer = new TronWeb({ fullHost: NILE_HOST, headers: apiHeaders, privateKey: key });
  const signed = await signer.trx.sign(structuredClone(tx));
  if (signed.txID !== tx.txID || signed.raw_data_hex !== tx.raw_data_hex || signed.signature?.length !== 1) throw Error('Signed transaction differs from the checked one; not sent');
  const entry = { ...record, txID: tx.txID, expiration: tx.raw_data.expiration };
  appendActionLog(policyId, { ...entry, stage: 'signed' });
  console.log(`Signed and recorded txID ${tx.txID}; broadcasting once.`);
  try {
    const res = await signer.trx.sendRawTransaction(signed);
    const response = { result: res?.result === true, code: res?.code ?? null, message: res?.message ? Buffer.from(res.message, 'hex').toString('utf8') : null };
    appendActionLog(policyId, { ...entry, stage: 'broadcast', response });
    if (!response.result) console.error(`Node rejected: ${response.code} ${response.message ?? ''}. Recorded; not retrying.`);
  } catch (e) {
    appendActionLog(policyId, { ...entry, stage: 'broadcast', response: { error: e?.message ?? String(e) } });
    console.error(`Broadcast outcome unknown (${e?.message ?? e}); checking the chain instead of resending.`);
  }
  let s = { status: 'UNKNOWN' };
  for (let round = 0; round < 40 && s.status !== 'SUCCESS' && s.status !== 'FAILED'; round += 1) {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    s = await chainStatus(tx.txID);
  }
  return s;
}

// Unsigned TriggerSmartContract for `data`, optionally re-encoded locally with a human signing window.
export async function buildCall({ signer, target, data, feeLimit, extendForReview = false }) {
  const r = await post('wallet/triggersmartcontract', { owner_address: hex41Of(signer), contract_address: hex41Of(target), data: data.slice(2), fee_limit: feeLimit, call_value: 0, visible: false });
  if (!r.result?.result || !r.transaction) throw Error('Node did not build the call: ' + JSON.stringify(r).slice(0, 300));
  let tx = r.transaction;
  if (extendForReview) {
    const extension = Math.ceil((Date.now() + SIGNING_WINDOW_MS - tx.raw_data.expiration) / 1000);
    tx = await tron.transactionBuilder.extendExpiration(tx, extension, { txLocal: true });
    if (tx.signature === undefined) delete tx.signature;
  }
  if (!tronUtils.transaction.txCheck(tx)) throw Error('raw_data_hex does not encode raw_data');
  const problems = checkCallTx(ethers, tx, { ownerHex41: hex41Of(signer), contractHex41: hex41Of(target), data, feeLimit, nowMs: Date.now() });
  if (problems.length) throw Error('Built call failed checks: ' + problems.join('; '));
  return tx;
}

export async function buildDeployment(kind, owner, token) {
  if (!KINDS[kind]) throw Error('kind must be token, factory or factoryV3');
  if (!TronWeb.isAddress(owner) || owner.startsWith('41')) throw Error('owner must be a base58 TRON address');
  const ownerHex41 = TronWeb.address.toHex(owner).toLowerCase();
  await assertNile();
  await assertNoOpenAttempt(kind, ownerHex41);
  const name = KINDS[kind];
  let parameters = [];
  let args = [];
  if (kind === 'factory' || kind === 'factoryV3') {
    if (!TronWeb.isAddress(token) || token.startsWith('41') || token === MAINNET_USDT) throw Error('Supply the deployed Nile mock token (base58)');
    if (!reproduction.runtimeWithoutMetadataMatches || (await runtimeHash(NILE.permit2)) !== reproduction.onChainRuntimeHash) throw Error('Nile Permit2 not reproduced or changed');
    const mock = await tron.trx.getContract(token);
    if (mock?.name !== KINDS.token || String(mock.origin_address).toLowerCase() !== ownerHex41 || !(await runtimeHash(token))) {
      throw Error('Token is not a NileMockUSDT deployed by this wallet');
    }
    parameters = [ethers.keccak256(ethers.toUtf8Bytes(NILE.networkLabel)), token, NILE.permit2, reproduction.onChainRuntimeHash];
    args = factoryConstructorArgs(ethers, { tokenHex41: TronWeb.address.toHex(token), permit2Hex41: NILE.permit2Hex, permit2RuntimeHash: reproduction.onChainRuntimeHash });
  }
  const artifact = artifacts[name];
  const unsigned = await tron.transactionBuilder.createSmartContract({
    name,
    abi: artifact.abi,
    bytecode: artifact.evm.bytecode.object,
    feeLimit: DEPLOY_OPTIONS.feeLimit,
    userFeePercentage: DEPLOY_OPTIONS.userFeePercentage,
    originEnergyLimit: DEPLOY_OPTIONS.originEnergyLimit,
    parameters,
  }, owner);
  // The node's default 60 s expiry is too short for a human review; re-encode locally with a longer one.
  const extension = Math.ceil((Date.now() + SIGNING_WINDOW_MS - unsigned.raw_data.expiration) / 1000);
  const tx = await tron.transactionBuilder.extendExpiration(unsigned, extension, { txLocal: true });
  if (tx.signature === undefined) delete tx.signature;
  if (!tronUtils.transaction.txCheck(tx)) throw Error('raw_data_hex does not encode raw_data');
  const creationCode = expectedCreationCode(ethers, artifact, args);
  const { problems, summary } = checkDeployTx(ethers, tx, { kind, ownerHex41, creationCode, nowMs: Date.now() });
  if (problems.length) throw Error('Built transaction failed checks: ' + problems.join('; '));
  return { tx, creationCode, summary: { ...summary, owner, expectedContract: TronWeb.address.fromHex(summary.expectedContractHex41), token: token ?? null } };
}
