// Local Nile page where a K1 signer of a SyncAccount (TronLink / imToken) signs one TIP-712 Execute and a relayer
// submits executeWithSignatures. Modelled on SyncNode R2 Level 2 ACCOUNT_BATCH: the server builds the plan
// (exact-allowance calls: [approve(Permit2, 0)] [approve(Permit2, amount)] Permit2.approve(USDT, node, amount,
// expiration)) with post-checks, fixes every term under a plan hash, verifies the wallet signature (recovers to
// the controller, signatureWeight ≥ threshold on chain) and simulates on Nile. Only with --enable-broadcast does
// the relayer (Nile-only deployer key in ../tron-policy/.env, never printed) send it, once per plan: the txID is
// recorded first, an unknown outcome is resolved from the chain, and a confirmed transaction is checked against
// the plan from the transaction itself. The page never receives keys and cannot send anything by itself.
//
// --new-account-for T… uses a brand-new account whose only signer is that K1 address (weight 1, threshold 1,
// random salt kept in cache/nile-wallet-account.<signer>.json). Until it exists, a plan is signed for the
// counterfactual address and the relayer submits factory.createAndExecuteWithSignatures (deploy + execute in one
// transaction); afterwards plans use executeWithSignatures as for any deployed account.
//
//   node scripts/nile-wallet-execute-server.mjs [--host 127.0.0.1] [--port 8794] [--account T… | --new-account-for T…] [--enable-broadcast]
import {readWalletCapabilityReport} from '../../sync-node-nile-orchestrator/src/wallet/capability-report.mjs';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { NILE } from './gov-core.mjs';
import { TRANSFER_TOKENS } from './msig-core.mjs';
import { TRC20_ABI, checkUserCallTx } from './approve-core.mjs';
import { SCHEME_K1_TYPED, encodeSignatures, executeTypedData, hashExecute, predictAccountAddress, tronExecuteTypedData } from './account-core.mjs';
import {
  PERMIT2_ALLOWANCE_ABI,
  buildAllowanceChecks,
  buildExactAllowanceCalls,
  compareExecutedTransaction,
  computePlanHash,
  createAndExecuteArgs,
  createAndExecuteWithSignaturesCalldata,
  executeWithSignaturesCalldata,
  k1OnlySigners,
  k1SignerIdOf,
  k1WeightIn,
} from './wallet-execute-core.mjs';
import { NILE_HOST, buildDir, createChain, deploymentBuildId, readEnvValue, root, toEvm } from './chain.mjs';

const require = createRequire(import.meta.url);
const { TronWeb } = require('tronweb');
const { ethers } = require('ethers');
const { normalizeTronAddress } = require('./tron-address.cjs');

const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
let port = 8794;
let host = '127.0.0.1';
let accountArg = null;
let newAccountFor = null;
let broadcastEnabled = false;
try {
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--enable-broadcast') broadcastEnabled = true;
    else if (argv[i] === '--port' && argv[i + 1]) port = Number(argv[(i += 1)]);
    else if (argv[i] === '--host' && argv[i + 1]) host = argv[(i += 1)];
    else if (argv[i] === '--account' && argv[i + 1]) accountArg = argv[(i += 1)];
    else if (argv[i] === '--new-account-for' && argv[i + 1]) newAccountFor = argv[(i += 1)];
    else throw Error('Unknown argument ' + argv[i]);
  }
  if (accountArg && newAccountFor) throw Error('use either --account or --new-account-for, not both');
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('--port must be 1024-65535');
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host === '0.0.0.0') throw Error('--host must be one specific IPv4 address (not 0.0.0.0)');
} catch (e) {
  console.error('REFUSED: ' + e.message);
  process.exit(2);
}

const HOST_HEADER = `${host}:${port}`;
const ORIGIN = `http://${HOST_HEADER}`;
const FEE_LIMIT = 200_000_000;
const AMOUNT = 1_000_000n;
const PLAN_DEADLINE_SECONDS = 15 * 60;
const PERMIT2_EXPIRATION_SECONDS = 24 * 60 * 60;
const ENV_FILE = path.resolve(root, '..', 'tron-policy', '.env');
const LOG_FILE = path.join(root, 'cache', 'nile-wallet-execute-log.jsonl');
const UNRESOLVED = ['BROADCASTING', 'UNKNOWN', 'PENDING'];

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const accountManifestFile = path.join(root, 'nile-account-manifest.local.json');
const syncManifestFile = path.join(root, 'nile-sync-manifest.local.json');
for (const f of [accountManifestFile, syncManifestFile]) if (!fs.existsSync(f)) throw Error(`Missing ${path.basename(f)}`);
const accountManifest = readJson(accountManifestFile);
const syncManifest = readJson(syncManifestFile);
if (accountManifest.chainId !== NILE.chainId || syncManifest.chainId !== NILE.chainId) throw Error('manifests are not for Nile');

function accountFromPasskeyState() {
  const file = path.join(root, 'cache', 'nile-passkey-state.json');
  if (!fs.existsSync(file)) return null;
  const s = readJson(file);
  return s.chainId === NILE.chainId ? s.account?.hex41 ?? null : null;
}

const usdt = TRANSFER_TOKENS.nile.find((t) => t.symbol === 'USDT');
const factory = normalizeTronAddress(accountManifest.hex41.factory);
const implementation = normalizeTronAddress(accountManifest.hex41.implementation);
const permit2 = normalizeTronAddress(syncManifest.hex41.permit2);
const node = normalizeTronAddress(syncManifest.hex41.spender);
const accountBuildDir = buildDir(deploymentBuildId({ manifestFile: accountManifestFile }));
const readBuild = (name) => readJson(path.join(accountBuildDir, name + '.json'));
const ACC = new ethers.Interface(readBuild('SyncAccount').abi);
const AF = new ethers.Interface(readBuild('SyncAccountFactory').abi);
const proxyBytecode = '0x' + readBuild('TRC1967Proxy').evm.bytecode.object.replace(/^0x/, '');

/** New-account configuration: generated once per signer and kept, so the counterfactual address is stable across restarts. */
let created = null;
if (newAccountFor) {
  const owner = normalizeTronAddress(newAccountFor.trim());
  if (!owner || /^410{40}$/.test(owner.hex41)) {
    console.error('REFUSED: --new-account-for is not a TRON address');
    process.exit(2);
  }
  const file = path.join(root, 'cache', `nile-wallet-account.${owner.base58}.json`);
  if (fs.existsSync(file)) {
    created = readJson(file);
    if (created.chainId !== NILE.chainId || created.factoryHex41 !== factory.hex41 || created.signerHex41 !== owner.hex41) throw Error(`${path.basename(file)} belongs to another chain, factory or signer`);
  } else {
    const signers = k1OnlySigners(owner.hex41);
    const salt = ethers.hexlify(randomBytes(32));
    const predicted = predictAccountAddress({ factoryHex41: factory.hex41, implementationHex41: implementation.hex41, signers, threshold: 1n, salt, proxyBytecode, ethers });
    created = {
      version: 1, chainId: NILE.chainId, factoryHex41: factory.hex41, implementationHex41: implementation.hex41, signerHex41: owner.hex41,
      signers: signers.map((s) => s.map(String)), threshold: '1', salt, account: { hex41: predicted.hex41, base58: predicted.base58 }, createdAt: new Date().toISOString(),
    };
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(created, null, 2) + '\n');
  }
}
const account = normalizeTronAddress(created?.account.hex41 ?? accountArg ?? accountFromPasskeyState() ?? '');
if (!account) {
  console.error('REFUSED: no SyncAccount; pass --account T… / --new-account-for T…, or run the Nile passkey round first');
  process.exit(2);
}
const STATE_FILE = path.join(root, 'cache', created ? `nile-wallet-execute-state.${account.base58}.json` : 'nile-wallet-execute-state.json');
const ERC20 = new ethers.Interface(TRC20_ABI);
const P2 = new ethers.Interface(PERMIT2_ALLOWANCE_ABI);
const VERSION = new ethers.Interface(['function version() view returns (string)']);
const errors = new ethers.Interface(
  [...new Map([...ACC.fragments, ...AF.fragments].filter((f) => f.type === 'error').map((f) => [f.format('sighash'), f.format('full')])).values()],
);

const apiKey = readEnvValue(ENV_FILE, 'TRONGRID_API_KEY');
const headers = apiKey ? { 'TRON-PRO-API-KEY': apiKey } : {};
const chain = createChain({ host: NILE_HOST, expectedChainId: NILE.chainId, headers, errors });
let signer = null;
let relayer = normalizeTronAddress(accountManifest.hex41.deployer);
if (broadcastEnabled) {
  const key = readEnvValue(ENV_FILE, 'NILE_DEPLOYER_PRIVATE_KEY') ?? '';
  if (!/^[0-9a-fA-F]{64}$/.test(key)) throw Error('NILE_DEPLOYER_PRIVATE_KEY in ../tron-policy/.env must be 64 hex characters');
  relayer = normalizeTronAddress(TronWeb.address.fromPrivateKey(key));
  signer = new TronWeb({ fullHost: NILE_HOST, headers, privateKey: key });
}
let hasCode = false;
let isFactoryAccount = false;
let onChainPrediction = null;
for (let attempt = 1; ; attempt += 1) {
  try {
    await chain.assertChain();
    if (created) onChainPrediction = normalizeTronAddress('41' + String(await chain.view(factory.hex41, AF, 'predictAccount', [created.signers, created.threshold, created.salt])).slice(2).toLowerCase());
    hasCode = (await chain.runtimeHash(account.hex41)) !== null;
    isFactoryAccount = hasCode && (await chain.view(factory.hex41, AF, 'isAccount', [toEvm(account.hex41)])) === true;
    break;
  } catch (e) {
    if (attempt === 5 || /chain id/.test(e?.message ?? '')) {
      console.error('REFUSED: cannot confirm the Nile chain id and account: ' + (e?.message ?? String(e)));
      process.exit(2);
    }
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
}
if (created && onChainPrediction?.hex41 !== account.hex41) {
  console.error(`REFUSED: factory.predictAccount gives ${onChainPrediction?.base58}, not the stored counterfactual ${account.base58}`);
  process.exit(2);
}
if (hasCode ? !isFactoryAccount : !created) {
  console.error(`REFUSED: ${account.base58} is not a deployed SyncAccount of factory ${factory.base58}`);
  process.exit(2);
}

let state = fs.existsSync(STATE_FILE) ? readJson(STATE_FILE) : { version: 1, chainId: NILE.chainId, accountHex41: account.hex41, executions: {} };
if (state.chainId !== NILE.chainId || state.accountHex41 !== account.hex41) throw Error(`${path.basename(STATE_FILE)} belongs to another chain or account`);
let pending = null;
const saveState = () => {
  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, (k, v) => (typeof v === 'bigint' ? v.toString() : v), 2) + '\n');
};
const log = (entry) => fs.appendFileSync(LOG_FILE, JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const view = (target, iface, method, args = []) => chain.view(target.hex41, iface, method, args);
const nowSeconds = async () => Math.floor((await chain.latestBlock()).timestampMs / 1000);
const usdtText = (units) => `${ethers.formatUnits(units, usdt.decimals)} USDT`;
const allowanceText = (units) => (BigInt(units) === ethers.MaxUint256 ? '无限' : usdtText(units));
const toBase58 = (hex41) => normalizeTronAddress(hex41).base58;
const unresolved = () => Object.values(state.executions).find((x) => UNRESOLVED.includes(x.status)) ?? null;
const accountDeployed = async () => (await chain.runtimeHash(account.hex41)) !== null;
const createTermsOf = () => ({ factoryHex41: factory.hex41, signers: created.signers, threshold: created.threshold, salt: created.salt });
const callTuples = (calls) => calls.map((c) => [toEvm(c.targetHex41), c.value, c.data]);
const checkTuples = (checks) => checks.map((k) => [toEvm(k.targetHex41), k.data, k.resultHash]);

const CALL_TEXT = {
  ERC20_APPROVE_ZERO: () => `USDT.approve(Permit2, 0)：先清零（现有额度既不是 0 也不是 ${usdtText(AMOUNT)}）`,
  ERC20_APPROVE_PERMIT2: () => `USDT.approve(Permit2, ${usdtText(AMOUNT)})：账户给 Permit2 的额度改为精确值`,
  PERMIT2_APPROVE: (t) => `Permit2.approve(USDT, 节点 ${node.base58}, ${usdtText(AMOUNT)}, 到期 ${new Date(Number(t.expiration) * 1000).toISOString()})`,
};

async function facts() {
  const out = { account: account.base58, relayer: relayer.base58, broadcastEnabled };
  out.nodeVersion = await view(node, VERSION, 'version');
  out.deployed = await accountDeployed();
  out.nonce = out.deployed ? String(await view(account, ACC, 'nonce')) : '0（未部署）';
  out.threshold = out.deployed ? String(await view(account, ACC, 'threshold')) : `${created.threshold}（部署配置）`;
  out.accountUsdt = usdtText(await view(usdt, ERC20, 'balanceOf', [toEvm(account.hex41)]));
  out.allowanceToPermit2 = allowanceText(await view(usdt, ERC20, 'allowance', [toEvm(account.hex41), toEvm(permit2.hex41)]));
  const [amount, expiration, nonce] = await view(permit2, P2, 'allowance', [toEvm(account.hex41), toEvm(usdt.hex41), toEvm(node.hex41)]);
  out.permit2AllowanceToNode = { amount: usdtText(amount), expiration: Number(expiration) ? new Date(Number(expiration) * 1000).toISOString() : '0', nonce: String(nonce) };
  out.relayerTrx = Number((await chain.getAccount(relayer.hex41))?.balance ?? 0) / 1e6;
  return out;
}

const publicExecutions = () => Object.values(state.executions).map((x) => ({ planId: x.planId, planHash: x.planHash, controller: x.controller, txID: x.txID, status: x.status, energy: x.energy ?? null, evidence: x.evidence ?? null }));
const publicConfig = () => ({
  broadcastEnabled, origin: ORIGIN, chainId: NILE.chainId, account: account.base58, factory: factory.base58,
  token: usdt.base58, permit2: permit2.base58, node: node.base58, relayer: relayer.base58, amount: usdtText(AMOUNT),
  newAccount: created ? { signer: toBase58(created.signerHex41), threshold: created.threshold, salt: created.salt } : null,
  executions: publicExecutions(),
});

async function plan(b) {
  const open = unresolved();
  if (open) throw Error(`execution ${open.txID} is ${open.status}; resolve it with “查链” before a new plan`);
  const controller = normalizeTronAddress(String(b?.controller ?? '').trim());
  if (!controller) throw Error('controller is not a TRON address');
  const isNew = !(await accountDeployed());
  const threshold = isNew ? BigInt(created.threshold) : BigInt(await view(account, ACC, 'threshold'));
  const weight = isNew ? k1WeightIn(created.signers, controller.hex41) : BigInt(await view(account, ACC, 'signerWeight', [k1SignerIdOf(controller.hex41)]));
  if (weight === 0n) throw Error(`${controller.base58} is not a signer of ${account.base58}`);
  if (weight < threshold) throw Error(`${controller.base58} has weight ${weight}, below the threshold ${threshold}`);
  const now = await nowSeconds();
  const nonce = isNew ? 0n : BigInt(await view(account, ACC, 'nonce'));
  const currentErc20Allowance = BigInt(await view(usdt, ERC20, 'allowance', [toEvm(account.hex41), toEvm(permit2.hex41)]));
  const [, , permit2Nonce] = await view(permit2, P2, 'allowance', [toEvm(account.hex41), toEvm(usdt.hex41), toEvm(node.hex41)]);
  const expiration = BigInt(now + PERMIT2_EXPIRATION_SECONDS);
  const deadline = now + PLAN_DEADLINE_SECONDS;
  const base = { tokenHex41: usdt.hex41, permit2Hex41: permit2.hex41, spenderHex41: node.hex41, amount: AMOUNT, expiration };
  const calls = buildExactAllowanceCalls(ethers, { ...base, currentErc20Allowance });
  const checks = buildAllowanceChecks(ethers, { ...base, accountHex41: account.hex41, permit2Nonce: BigInt(permit2Nonce) });
  const terms = {
    planId: randomBytes(16).toString('hex'), chainId: NILE.chainId, controllerHex41: controller.hex41, accountHex41: account.hex41,
    ...base, nonce, deadline, calls, checks,
    ...(isNew ? { create: createTermsOf() } : {}),
  };
  const typed = executeTypedData({ chainId: NILE.chainId, accountHex41: account.hex41, calls, checks, nonce, deadline });
  const digest = hashExecute(ethers, { chainId: NILE.chainId, accountHex41: account.hex41, calls, checks, nonce, deadline });
  // A counterfactual account has no code to ask; the factory simulation after signing checks the signature against the contract's own digest.
  if (!isNew && (await view(account, ACC, 'hashExecute', [callTuples(calls), checkTuples(checks), nonce, deadline])) !== digest) throw Error('account.hashExecute differs from the local TIP-712 digest');
  pending = { terms, planHash: computePlanHash(ethers, terms), typed, digest };
  log({ event: 'plan', planId: terms.planId, planHash: pending.planHash, controller: controller.base58, nonce: String(nonce), create: isNew, calls: calls.map((c) => c.kind) });
  return {
    planId: terms.planId,
    planHash: pending.planHash,
    digest,
    controller: controller.base58,
    typedData: tronExecuteTypedData(typed, toBase58),
    summary: {
      签名内容: 'SyncAccount Execute（TIP-712），由账户执行以下调用；钱包会逐字段显示',
      账户: isNew ? `${account.base58}（尚未部署：中继调用工厂 ${factory.base58}.createAndExecuteWithSignatures，在同一笔交易里按下面的配置部署并执行）` : account.base58,
      ...(isNew ? { 新账户配置: `唯一签名人 ${toBase58(created.signerHex41)}（K1，权重 1），门槛 ${created.threshold}，salt ${created.salt}` } : {}),
      签名人: `${controller.base58}（权重 ${weight}，门槛 ${threshold}）`,
      调用: calls.map((c, i) => `${i + 1}. ${CALL_TEXT[c.kind](terms)}`),
      后置校验: [
        `allowance(账户, Permit2) = ${usdtText(AMOUNT)}`,
        `Permit2.allowance(账户, USDT, 节点) = (${usdtText(AMOUNT)}, 到期 ${expiration}, nonce ${permit2Nonce})`,
        '任一项不符整笔回滚',
      ],
      现有额度: `账户给 Permit2：${allowanceText(currentErc20Allowance)}`,
      不转出代币: '没有 transfer，也不带 TRX；节点当前逻辑没有按 Permit2 额度拉取的函数',
      nonce: nonce.toString(),
      截止: new Date(deadline * 1000).toISOString(),
      digest,
      planHash: pending.planHash,
    },
  };
}

async function signature(b) {
  const p = pending;
  if (!p || String(b?.planId) !== p.terms.planId) throw Error('no such plan; request a new one');
  if (computePlanHash(ethers, p.terms) !== p.planHash) throw Error('stored plan no longer matches its plan hash');
  if ((await nowSeconds()) >= p.terms.deadline) throw Error('plan expired; request a new one');
  const sig = String(b?.signature ?? '');
  if (!/^0x[0-9a-fA-F]{130}$/.test(sig)) throw Error('signature must be 65 bytes hex');
  let recovered;
  try {
    recovered = ethers.verifyTypedData(p.typed.domain, p.typed.types, p.typed.message, sig);
  } catch (e) {
    throw Error('signature does not recover: ' + e.message);
  }
  const recoveredHex41 = '41' + recovered.slice(2).toLowerCase();
  if (recoveredHex41 !== p.terms.controllerHex41) throw Error(`signature recovers to ${toBase58(recoveredHex41)}, not the plan controller ${toBase58(p.terms.controllerHex41)}; the wallet signed different data`);
  const signatures = [{ scheme: SCHEME_K1_TYPED, signerId: k1SignerIdOf(p.terms.controllerHex41), data: sig }];
  const sigTuples = signatures.map((s) => [s.scheme, s.signerId, s.data]);
  let weight;
  let threshold;
  let verification;
  if (p.terms.create) {
    if (await accountDeployed()) throw Error('the account was deployed after this plan was made; request a new plan');
    threshold = BigInt(p.terms.create.threshold);
    weight = k1WeightIn(p.terms.create.signers, recoveredHex41);
    if (weight < threshold) throw Error(`signer weight ${weight} in the new account configuration is below the threshold ${threshold}`);
    p.target = factory;
    p.iface = AF;
    p.method = 'createAndExecuteWithSignatures';
    p.data = createAndExecuteWithSignaturesCalldata(ethers, { ...p.terms, signatures: sigTuples });
    p.args = createAndExecuteArgs({ ...p.terms, signatures: sigTuples });
    verification = `新账户配置中签名人权重 ${weight} ≥ 门槛 ${threshold}；工厂模拟里由新部署的账户按自身 TIP-712 摘要验证签名`;
  } else {
    weight = BigInt(await view(account, ACC, 'signatureWeight', [p.digest, encodeSignatures(ethers, signatures)]));
    threshold = BigInt(await view(account, ACC, 'threshold'));
    if (weight < threshold) throw Error(`signatureWeight ${weight} is below the threshold ${threshold}`);
    p.target = account;
    p.iface = ACC;
    p.method = 'executeWithSignatures';
    p.data = executeWithSignaturesCalldata(ethers, { ...p.terms, signatures: sigTuples });
    p.args = [callTuples(p.terms.calls), checkTuples(p.terms.checks), p.terms.nonce, p.terms.deadline, sigTuples];
    verification = `链上 signatureWeight ${weight} ≥ 门槛 ${threshold}`;
  }
  if (p.iface.encodeFunctionData(p.method, p.args) !== p.data) throw Error(`${p.method} calldata differs from the artifact ABI`);
  const sim = await chain.simulate(relayer.hex41, p.target.hex41, p.iface, p.method, p.args);
  if (!sim.ok) {
    p.data = null;
    throw Error(`simulation on Nile refused: ${sim.reason}`);
  }
  p.signature = sig;
  p.simulatedEnergy = sim.energy;
  log({ event: 'signature', planId: p.terms.planId, recovered: toBase58(recoveredHex41), weight: String(weight), method: p.method, energy: sim.energy });
  return { planId: p.terms.planId, recovered: toBase58(recoveredHex41), signatureWeight: String(weight), threshold: String(threshold), method: p.method, verification, simulated: true, energy: sim.energy };
}

async function waitFinal(txID) {
  for (let i = 0; i < 40; i += 1) {
    try {
      const s = await chain.chainStatus(txID);
      if (s.status === 'SUCCESS' || s.status === 'FAILED') return s;
    } catch {
      /* node busy; keep polling */
    }
    await sleep(3000);
  }
  return null;
}

/** Evidence from the transaction itself plus the resulting chain state. */
async function evidence(x) {
  const out = [];
  const add = (name, pass, detail = null) => out.push({ name, pass, detail });
  const tx = await chain.http('wallet/gettransactionbyid', { value: x.txID });
  const mismatch = compareExecutedTransaction(ethers, tx, { ...x.terms, relayerHex41: x.relayerHex41 });
  const route = x.terms.create ? 'factory.createAndExecuteWithSignatures, signers / threshold / salt' : 'account.executeWithSignatures';
  add(`transaction executed exactly the plan (relayer → ${route}, calls / checks / nonce / deadline / signer)`, mismatch === null, mismatch);
  add('plan hash recomputed from stored terms', computePlanHash(ethers, x.terms) === x.planHash);
  if (x.terms.create) {
    const deployed = (await accountDeployed()) && (await view(factory, AF, 'isAccount', [toEvm(account.hex41)])) === true;
    add('account deployed at the counterfactual address and factory.isAccount', deployed, account.base58);
    const weight = BigInt(await view(account, ACC, 'signerWeight', [k1SignerIdOf(x.terms.controllerHex41)]));
    const threshold = BigInt(await view(account, ACC, 'threshold'));
    add(`signerWeight(controller) = ${k1WeightIn(x.terms.create.signers, x.terms.controllerHex41)}, threshold = ${x.terms.create.threshold}`, weight === k1WeightIn(x.terms.create.signers, x.terms.controllerHex41) && threshold === BigInt(x.terms.create.threshold), `${weight} / ${threshold}`);
  }
  add(`account nonce = ${BigInt(x.terms.nonce) + 1n}`, BigInt(await view(account, ACC, 'nonce')) === BigInt(x.terms.nonce) + 1n);
  const allowance = BigInt(await view(usdt, ERC20, 'allowance', [toEvm(account.hex41), toEvm(permit2.hex41)]));
  add(`allowance(account → Permit2) = ${usdtText(x.terms.amount)}`, allowance === BigInt(x.terms.amount), allowanceText(allowance));
  const [amount, expiration] = await view(permit2, P2, 'allowance', [toEvm(account.hex41), toEvm(usdt.hex41), toEvm(node.hex41)]);
  add('Permit2.allowance(account, USDT, node) = plan amount / expiration', BigInt(amount) === BigInt(x.terms.amount) && BigInt(expiration) === BigInt(x.terms.expiration), `${usdtText(amount)}, ${expiration}`);
  return out;
}

async function relay(b) {
  if (!broadcastEnabled) throw Error('the server was started without --enable-broadcast; nothing is sent');
  const p = pending;
  if (!p?.data || String(b?.planId) !== p.terms.planId) throw Error('sign this plan with the wallet first');
  if (state.executions[p.terms.planId]) throw Error('this plan was already relayed; plans are relayed at most once');
  const open = unresolved();
  if (open) throw Error(`execution ${open.txID} is ${open.status}; resolve it with “查链”, do not resend`);
  if (computePlanHash(ethers, p.terms) !== p.planHash) throw Error('stored plan no longer matches its plan hash');
  if ((await nowSeconds()) >= p.terms.deadline) throw Error('plan expired; request and sign a new one');
  if (p.terms.create) {
    if (await accountDeployed()) throw Error('the account already exists; request a new plan');
  } else {
    const nonce = BigInt(await view(account, ACC, 'nonce'));
    if (nonce !== BigInt(p.terms.nonce)) throw Error(`account nonce is now ${nonce}, the plan was signed for ${p.terms.nonce}; request a new plan`);
  }
  const args = p.iface.decodeFunctionData(p.method, p.data);
  const sim = await chain.simulate(relayer.hex41, p.target.hex41, p.iface, p.method, [...args]);
  if (!sim.ok) throw Error(`simulation refused: ${sim.reason}`);
  const tx = await chain.buildTrigger({ ownerHex41: relayer.hex41, targetHex41: p.target.hex41, data: p.data, feeLimit: FEE_LIMIT });
  const problems = checkUserCallTx(ethers, tx, { ownerHex41: relayer.hex41, targetHex41: p.target.hex41, data: p.data, feeLimit: FEE_LIMIT, nowMs: Date.now() });
  if (problems.length) throw Error('built transaction failed checks: ' + problems.join('; '));
  const x = {
    planId: p.terms.planId, planHash: p.planHash, controller: toBase58(p.terms.controllerHex41), relayerHex41: relayer.hex41,
    terms: p.terms, txID: tx.txID, status: 'BROADCASTING', recordedAt: new Date().toISOString(),
  };
  state.executions[x.planId] = x;
  saveState();
  pending = null;
  log({ event: 'broadcast', planId: x.planId, txID: x.txID });
  const sent = await chain.broadcastOnce(await signer.trx.sign(tx));
  if (sent.result === false) {
    x.status = 'REFUSED';
    x.message = `${sent.code}: ${sent.message}`;
    saveState();
    throw Error(`node refused the transaction (${sent.code}): ${sent.message}`);
  }
  const r = await waitFinal(x.txID);
  if (!r) {
    x.status = 'UNKNOWN';
    saveState();
    throw Error(`outcome of ${x.txID} unknown after 2 minutes; use “查链”, do not resend`);
  }
  Object.assign(x, { status: r.status, blockNumber: r.blockNumber, energy: r.energy, feeSun: r.feeSun, revert: r.revert ?? null });
  if (r.status === 'SUCCESS') x.evidence = await evidence(x);
  saveState();
  log({ event: 'result', planId: x.planId, txID: x.txID, status: x.status, energy: x.energy });
  return publicExecutions().find((e) => e.planId === x.planId);
}

async function recheck(b) {
  const x = state.executions[String(b?.planId)];
  if (!x?.txID) throw Error('no transaction recorded for this plan');
  const s = await chain.chainStatus(x.txID);
  if (s.status === 'SUCCESS' || s.status === 'FAILED') {
    Object.assign(x, { status: s.status, blockNumber: s.blockNumber, energy: s.energy, feeSun: s.feeSun, revert: s.revert ?? null });
    if (s.status === 'SUCCESS' && !x.evidence) x.evidence = await evidence(x);
  } else if (x.status === 'BROADCASTING' || x.status === 'UNKNOWN') {
    x.status = s.status === 'PENDING' ? 'PENDING' : x.status;
  }
  saveState();
  return { chain: s.status, ...publicExecutions().find((e) => e.planId === x.planId) };
}

const staticRoutes = {
  '/': ['nile-wallet-execute.html', 'text/html; charset=utf-8'],
  '/nile-wallet-execute.mjs': ['nile-wallet-execute.mjs', 'text/javascript; charset=utf-8'],
  '/gov-core.mjs': ['gov-core.mjs', 'text/javascript; charset=utf-8'],
};
const securityHeaders = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  // connect-src stays open because the wallet-injected tronWeb issues its own node requests from this page.
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src *; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};
const sendJson = (res, status, body) => res.writeHead(status, { ...securityHeaders, 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(body, (k, v) => (typeof v === 'bigint' ? v.toString() : v)));

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(Error('Body too large'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

let busy = false;
const postRoutes = { '/plan': plan, '/signature': signature, '/relay': relay, '/recheck': recheck };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', ORIGIN);
  try {
    if (req.headers.host !== HOST_HEADER) {
      return res.writeHead(421, { ...securityHeaders, 'Content-Type': 'text/plain; charset=utf-8' }).end(`Open ${ORIGIN}/`);
    }
    if (url.pathname === '/favicon.ico') return res.writeHead(204, { 'Cache-Control': 'max-age=86400' }).end();
    if (req.method === 'POST') {
      const route = postRoutes[url.pathname];
      if (!route) return sendJson(res, 404, { error: 'Unknown route' });
      if (req.headers.origin !== ORIGIN || !String(req.headers['content-type']).startsWith('application/json')) return sendJson(res, 403, { error: 'Forbidden' });
      if (busy) return sendJson(res, 409, { error: 'another request is running' });
      busy = true;
      try {
        console.log(new Date().toISOString(), req.socket.remoteAddress, 'POST', url.pathname);
        return sendJson(res, 200, await route(JSON.parse(await readBody(req, 16 * 1024))));
      } catch (e) {
        const error = e?.message ?? String(e);
        console.log(new Date().toISOString(), 'REFUSED', url.pathname, error);
        log({ event: 'refused', route: url.pathname, error });
        return sendJson(res, 500, { error });
      } finally {
        busy = false;
      }
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405, { Allow: 'GET, HEAD, POST' }).end();
    if (url.pathname === '/api/wallet/capabilities') return sendJson(res, 200, await readWalletCapabilityReport());
    if (url.pathname === '/config.json') return sendJson(res, 200, publicConfig());
    if (url.pathname === '/facts') return sendJson(res, 200, await facts());
    const route = staticRoutes[url.pathname];
    if (!route) return res.writeHead(404).end();
    res.writeHead(200, { ...securityHeaders, 'Content-Type': route[1] });
    return res.end(req.method === 'HEAD' ? undefined : fs.readFileSync(path.join(here, route[0])));
  } catch (e) {
    return sendJson(res, 500, { error: e?.message ?? String(e) });
  }
});

server.listen(port, host, () => {
  const kind = created ? `new account for ${toBase58(created.signerHex41)}, ${hasCode ? 'deployed' : 'not deployed yet'}` : 'deployed';
  console.log(`Nile wallet-signer page on ${ORIGIN}/ (account ${account.base58}, ${kind}; relayer ${relayer.base58}; broadcast ${broadcastEnabled ? 'ENABLED' : 'disabled'})`);
});
