// Local Nile page for a MetaMask (Tron Snap) EOA. TRON has no EIP-7702 / ERC-4337, so the EOA cannot run code at
// its own address; it is instead the only K1 signer (weight 1, threshold 1) of its own SyncAccount and sends one
// transaction itself, confirmed in MetaMask: factory.createAndExecute while the account does not exist (deploy +
// execute, the factory passes msg.sender as the authorizer), account.execute afterwards. The calls are
// [USDT.approve(Permit2, 0)] [USDT.approve(Permit2, max)] Permit2.approve(USDT, node, amount, expiration), with
// post-checks pinning both allowances, so the result is atomic.
//
// The server builds and simulates the transaction from the EOA, the page asks MetaMask to sign exactly that
// transaction, and the server verifies the wallet returned the same txID / raw_data with one signature by the EOA.
// Only with --enable-broadcast does it send that signed transaction, once per plan: the txID is recorded first, an
// unknown outcome is resolved from the chain, and a confirmed transaction is checked against the plan from the
// transaction, its events and the resulting chain state. The server holds no key; the EOA pays the energy.
//
//   npm run build:metamask-adapter   (bundles the wallet adapter into cache/vendor once)
//   node scripts/nile-metamask-account-server.mjs [--host 127.0.0.1] [--port 8795] [--enable-broadcast]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { NILE } from './gov-core.mjs';
import { TRANSFER_TOKENS } from './msig-core.mjs';
import { TRC20_ABI, checkUserCallTx } from './approve-core.mjs';
import { predictAccountAddress } from './account-core.mjs';
import { PERMIT2_ALLOWANCE_ABI, k1OnlySigners, k1SignerIdOf, k1WeightIn } from './wallet-execute-core.mjs';
import {
  CREATE_AND_EXECUTE_ABI,
  EXECUTE_ABI,
  ROUTE_CREATE,
  ROUTE_EXECUTE,
  UINT256_MAX,
  buildMaxAllowanceCalls,
  buildMaxAllowanceChecks,
  compareDirectTransaction,
  computeMetaMaskPlanHash,
  directCall,
  recoverTxSigner,
  signedTransactionProblems,
} from './metamask-account-core.mjs';
import { NILE_HOST, buildDir, createChain, deploymentBuildId, readEnvValue, root, toEvm } from './chain.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');
const { normalizeTronAddress } = require('./tron-address.cjs');

const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
let port = 8795;
let host = '127.0.0.1';
let broadcastEnabled = false;
try {
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--enable-broadcast') broadcastEnabled = true;
    else if (argv[i] === '--port' && argv[i + 1]) port = Number(argv[(i += 1)]);
    else if (argv[i] === '--host' && argv[i + 1]) host = argv[(i += 1)];
    else throw Error('Unknown argument ' + argv[i]);
  }
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('--port must be 1024-65535');
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host === '0.0.0.0') throw Error('--host must be one specific IPv4 address (not 0.0.0.0)');
} catch (e) {
  console.error('REFUSED: ' + e.message);
  process.exit(2);
}

const HOST_HEADER = `${host}:${port}`;
const ORIGIN = `http://${HOST_HEADER}`;
const FEE_LIMIT = 150_000_000;
const AMOUNT = 1_000_000n;
const PERMIT2_EXPIRATION_SECONDS = 24 * 60 * 60;
const SIGNING_WINDOW_MS = 5 * 60 * 1000;
const BANDWIDTH_RESERVE_SUN = 2_000_000n;
const ENV_FILE = path.resolve(root, '..', 'tron-policy', '.env');
const ADAPTER_FILE = path.join(root, 'cache', 'vendor', 'metamask-tron-adapter.mjs');
const STATE_FILE = path.join(root, 'cache', 'nile-metamask-account-state.json');
const LOG_FILE = path.join(root, 'cache', 'nile-metamask-account-log.jsonl');
const UNRESOLVED = ['BROADCASTING', 'UNKNOWN', 'PENDING'];
if (!fs.existsSync(ADAPTER_FILE)) {
  console.error('REFUSED: cache/vendor/metamask-tron-adapter.mjs is missing; run npm run build:metamask-adapter first');
  process.exit(2);
}

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const accountManifestFile = path.join(root, 'nile-account-manifest.local.json');
const syncManifestFile = path.join(root, 'nile-sync-manifest.local.json');
for (const f of [accountManifestFile, syncManifestFile]) if (!fs.existsSync(f)) throw Error(`Missing ${path.basename(f)}`);
const accountManifest = readJson(accountManifestFile);
const syncManifest = readJson(syncManifestFile);
if (accountManifest.chainId !== NILE.chainId || syncManifest.chainId !== NILE.chainId) throw Error('manifests are not for Nile');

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
const DIRECT = { [ROUTE_CREATE]: new ethers.Interface(CREATE_AND_EXECUTE_ABI), [ROUTE_EXECUTE]: new ethers.Interface(EXECUTE_ABI) };
const ERC20 = new ethers.Interface(TRC20_ABI);
const P2 = new ethers.Interface(PERMIT2_ALLOWANCE_ABI);
const VERSION = new ethers.Interface(['function version() view returns (string)']);
const errors = new ethers.Interface(
  [...new Map([...ACC.fragments, ...AF.fragments].filter((f) => f.type === 'error').map((f) => [f.format('sighash'), f.format('full')])).values()],
);
const EXECUTED_TOPIC = ACC.getEvent('Executed').topicHash;
const ACCOUNT_CREATED_TOPIC = AF.getEvent('AccountCreated').topicHash;

const apiKey = readEnvValue(ENV_FILE, 'TRONGRID_API_KEY');
const headers = apiKey ? { 'TRON-PRO-API-KEY': apiKey } : {};
const chain = createChain({ host: NILE_HOST, expectedChainId: NILE.chainId, headers, errors });
for (let attempt = 1; ; attempt += 1) {
  try {
    await chain.assertChain();
    if (!(await chain.runtimeHash(factory.hex41))) throw Error(`factory ${factory.base58} has no code`);
    break;
  } catch (e) {
    if (attempt === 5 || /chain id|no code/.test(e?.message ?? '')) {
      console.error('REFUSED: cannot confirm the Nile chain id and factory: ' + (e?.message ?? String(e)));
      process.exit(2);
    }
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
}

let state = fs.existsSync(STATE_FILE) ? readJson(STATE_FILE) : { version: 1, chainId: NILE.chainId, executions: {} };
if (state.chainId !== NILE.chainId) throw Error(`${path.basename(STATE_FILE)} belongs to another chain`);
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
const allowanceText = (units) => (BigInt(units) === UINT256_MAX ? '无限（uint256 max）' : usdtText(units));
const trxText = (sun) => `${ethers.formatUnits(sun, 6)} TRX`;
const toBase58 = (hex41) => normalizeTronAddress(hex41).base58;
const unresolved = () => Object.values(state.executions).find((x) => UNRESOLVED.includes(x.status)) ?? null;
const hasCode = async (a) => (await chain.runtimeHash(a.hex41)) !== null;
const trxBalanceSun = async (a) => BigInt((await chain.getAccount(a.hex41))?.balance ?? 0);

function ownerOf(value) {
  const owner = normalizeTronAddress(String(value ?? '').trim());
  if (!owner || /^410{40}$/.test(owner.hex41)) throw Error('owner is not a TRON address');
  return owner;
}

/** Per-owner account configuration: generated once and kept, so the account address is stable across restarts. */
function configFor(owner, { create }) {
  const file = path.join(root, 'cache', `nile-metamask-account.${owner.base58}.json`);
  if (fs.existsSync(file)) {
    const c = readJson(file);
    if (c.chainId !== NILE.chainId || c.factoryHex41 !== factory.hex41 || c.ownerHex41 !== owner.hex41) throw Error(`${path.basename(file)} belongs to another chain, factory or owner`);
    return c;
  }
  if (!create) return null;
  const signers = k1OnlySigners(owner.hex41);
  const salt = ethers.hexlify(randomBytes(32));
  const predicted = predictAccountAddress({ factoryHex41: factory.hex41, implementationHex41: implementation.hex41, signers, threshold: 1n, salt, proxyBytecode, ethers });
  const c = {
    version: 1, chainId: NILE.chainId, factoryHex41: factory.hex41, implementationHex41: implementation.hex41, ownerHex41: owner.hex41,
    signers: signers.map((s) => s.map(String)), threshold: '1', salt, account: { hex41: predicted.hex41, base58: predicted.base58 }, createdAt: new Date().toISOString(),
  };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(c, null, 2) + '\n');
  return c;
}

/** The factory's own prediction must equal the stored address; an address with code must be this factory's account. */
async function accountOf(cfg) {
  const predicted = normalizeTronAddress('41' + String(await view(factory, AF, 'predictAccount', [cfg.signers, cfg.threshold, cfg.salt])).slice(2).toLowerCase());
  if (predicted?.hex41 !== cfg.account.hex41) throw Error(`factory.predictAccount gives ${predicted?.base58}, not the stored ${cfg.account.base58}`);
  const account = normalizeTronAddress(cfg.account.hex41);
  const deployed = await hasCode(account);
  if (deployed && (await view(factory, AF, 'isAccount', [toEvm(account.hex41)])) !== true) throw Error(`${account.base58} has code but is not an account of factory ${factory.base58}`);
  return { account, deployed };
}

async function facts(owner) {
  const out = { factory: factory.base58, nodeVersion: await view(node, VERSION, 'version'), broadcastEnabled };
  if (!owner) return out;
  out.owner = owner.base58;
  out.ownerTrx = trxText(await trxBalanceSun(owner));
  out.ownerUsdt = usdtText(await view(usdt, ERC20, 'balanceOf', [toEvm(owner.hex41)]));
  const cfg = configFor(owner, { create: false });
  if (!cfg) return { ...out, account: '（尚未生成：申请计划时生成配置和预测地址）' };
  const { account, deployed } = await accountOf(cfg);
  out.account = account.base58;
  out.deployed = deployed;
  if (deployed) {
    out.signerWeight = String(await view(account, ACC, 'signerWeight', [k1SignerIdOf(owner.hex41)]));
    out.threshold = String(await view(account, ACC, 'threshold'));
  }
  out.accountUsdt = usdtText(await view(usdt, ERC20, 'balanceOf', [toEvm(account.hex41)]));
  out.allowanceToPermit2 = allowanceText(await view(usdt, ERC20, 'allowance', [toEvm(account.hex41), toEvm(permit2.hex41)]));
  const [amount, expiration, nonce] = await view(permit2, P2, 'allowance', [toEvm(account.hex41), toEvm(usdt.hex41), toEvm(node.hex41)]);
  out.permit2AllowanceToNode = { amount: usdtText(amount), expiration: Number(expiration) ? new Date(Number(expiration) * 1000).toISOString() : '0', nonce: String(nonce) };
  return out;
}

const publicExecutions = () =>
  Object.values(state.executions).map((x) => ({ planId: x.planId, planHash: x.planHash, owner: toBase58(x.terms.ownerHex41), account: toBase58(x.terms.accountHex41), route: x.terms.route, txID: x.txID, status: x.status, energy: x.energy ?? null, feeSun: x.feeSun ?? null, evidence: x.evidence ?? null }));
const publicConfig = () => ({
  broadcastEnabled, origin: ORIGIN, chainId: NILE.chainId, factory: factory.base58, token: usdt.base58, permit2: permit2.base58, node: node.base58,
  amount: usdtText(AMOUNT), permit2ExpirationHours: PERMIT2_EXPIRATION_SECONDS / 3600, executions: publicExecutions(),
});

const CALL_TEXT = {
  ERC20_APPROVE_ZERO: () => 'USDT.approve(Permit2, 0)：先清零（现有额度既不是 0 也不是无限）',
  ERC20_APPROVE_PERMIT2_MAX: () => 'USDT.approve(Permit2, uint256 max)：账户给 Permit2 无限额度',
  PERMIT2_APPROVE: (t) => `Permit2.approve(USDT, 节点 ${node.base58}, ${usdtText(t.amount)}, 到期 ${new Date(Number(t.expiration) * 1000).toISOString()})：激活节点的有限额度`,
};

async function plan(b) {
  const open = unresolved();
  if (open) throw Error(`execution ${open.txID} is ${open.status}; resolve it with “查链” before a new plan`);
  const owner = ownerOf(b?.owner);
  const cfg = configFor(owner, { create: true });
  const { account, deployed } = await accountOf(cfg);
  const route = deployed ? ROUTE_EXECUTE : ROUTE_CREATE;
  const weight = deployed ? BigInt(await view(account, ACC, 'signerWeight', [k1SignerIdOf(owner.hex41)])) : k1WeightIn(cfg.signers, owner.hex41);
  const threshold = deployed ? BigInt(await view(account, ACC, 'threshold')) : BigInt(cfg.threshold);
  if (weight < threshold) throw Error(`${owner.base58} has weight ${weight} in ${account.base58}, below the threshold ${threshold}`);

  const now = await nowSeconds();
  const currentErc20Allowance = BigInt(await view(usdt, ERC20, 'allowance', [toEvm(account.hex41), toEvm(permit2.hex41)]));
  const [, , permit2Nonce] = await view(permit2, P2, 'allowance', [toEvm(account.hex41), toEvm(usdt.hex41), toEvm(node.hex41)]);
  const expiration = BigInt(now + PERMIT2_EXPIRATION_SECONDS);
  const base = { tokenHex41: usdt.hex41, permit2Hex41: permit2.hex41, spenderHex41: node.hex41, amount: AMOUNT, expiration };
  const terms = {
    planId: randomBytes(16).toString('hex'), chainId: NILE.chainId, route, ownerHex41: owner.hex41, accountHex41: account.hex41, ...base,
    factoryHex41: factory.hex41, signers: cfg.signers, threshold: cfg.threshold, salt: cfg.salt,
    calls: buildMaxAllowanceCalls(ethers, { ...base, currentErc20Allowance }),
    checks: buildMaxAllowanceChecks(ethers, { ...base, accountHex41: account.hex41, permit2Nonce: BigInt(permit2Nonce) }),
  };
  const planHash = computeMetaMaskPlanHash(ethers, terms);
  const call = directCall(ethers, terms);
  const iface = DIRECT[route];
  if (iface.encodeFunctionData(call.method, call.args) !== call.data) throw Error(`${call.method} calldata differs from its ABI`);
  if (AF.getFunction('createAndExecute').selector !== DIRECT[ROUTE_CREATE].getFunction('createAndExecute').selector || ACC.getFunction('execute').selector !== DIRECT[ROUTE_EXECUTE].getFunction('execute').selector) throw Error('direct-call ABI differs from the compiled contracts');

  const sim = await chain.simulate(owner.hex41, call.targetHex41, iface, call.method, call.args);
  if (!sim.ok) throw Error(`simulation from ${owner.base58} on Nile refused: ${sim.reason}`);
  const energyFee = BigInt((await chain.chainParameter('getEnergyFee')) ?? 0);
  const estimatedSun = BigInt(sim.energy ?? 0) * energyFee + BANDWIDTH_RESERVE_SUN;
  const balance = await trxBalanceSun(owner);
  if (balance < estimatedSun) throw Error(`${owner.base58} holds ${trxText(balance)}; the transaction needs about ${trxText(estimatedSun)} (Energy ${sim.energy} × ${energyFee} sun + bandwidth). Fund the address on Nile first`);
  if (estimatedSun > BigInt(FEE_LIMIT)) throw Error(`estimated cost ${trxText(estimatedSun)} exceeds the fee limit ${trxText(FEE_LIMIT)}`);

  const tx = await chain.buildTrigger({ ownerHex41: owner.hex41, targetHex41: call.targetHex41, data: call.data, feeLimit: FEE_LIMIT, windowMs: SIGNING_WINDOW_MS });
  const problems = checkUserCallTx(ethers, tx, { ownerHex41: owner.hex41, targetHex41: call.targetHex41, data: call.data, feeLimit: FEE_LIMIT, nowMs: Date.now() });
  if (problems.length) throw Error('built transaction failed checks: ' + problems.join('; '));
  pending = { terms, planHash, call, tx, signed: null };
  log({ event: 'plan', planId: terms.planId, planHash, owner: owner.base58, account: account.base58, route, calls: terms.calls.map((c) => c.kind), txID: tx.txID, energy: sim.energy });
  return {
    planId: terms.planId,
    planHash,
    owner: owner.base58,
    transaction: tx,
    summary: {
      交易: `${owner.base58} 自己发送 → ${route === ROUTE_CREATE ? `工厂 ${factory.base58}.createAndExecute（部署账户并执行，同一笔交易）` : `账户 ${account.base58}.execute`}`,
      账户: `${account.base58}${deployed ? '' : '（尚未部署，本笔交易按下面的配置部署）'}`,
      账户配置: `唯一签名人 ${owner.base58}（K1，权重 1），门槛 ${cfg.threshold}，salt ${cfg.salt}`,
      调用: terms.calls.map((c, i) => `${i + 1}. ${CALL_TEXT[c.kind](terms)}`),
      后置校验: [
        'allowance(账户, Permit2) = uint256 max',
        `Permit2.allowance(账户, USDT, 节点) = (${usdtText(AMOUNT)}, 到期 ${expiration}, nonce ${permit2Nonce})`,
        '任一项不符整笔回滚',
      ],
      现有额度: `账户给 Permit2：${allowanceText(currentErc20Allowance)}`,
      不转出代币: '没有 transfer，也不带 TRX',
      Nile模拟: `从 ${owner.base58} 模拟成功，Energy ${sim.energy}`,
      预计费用: `约 ${trxText(estimatedSun)}（Energy × ${energyFee} sun + 带宽预留；fee_limit ${trxText(FEE_LIMIT)}），由 ${owner.base58} 支付；当前余额 ${trxText(balance)}`,
      txID: tx.txID,
      签名有效期至: new Date(Number(tx.raw_data.expiration)).toISOString(),
      planHash,
    },
  };
}

function requirePending(b) {
  const p = pending;
  if (!p || String(b?.planId) !== p.terms.planId) throw Error('no such plan; request a new one');
  if (computeMetaMaskPlanHash(ethers, p.terms) !== p.planHash) throw Error('stored plan no longer matches its plan hash');
  if (Number(p.tx.raw_data.expiration) - Date.now() < 5_000) throw Error('the transaction expired; request a new plan');
  return p;
}

async function signed(b) {
  const p = requirePending(b);
  const s = b?.signed;
  const problems = signedTransactionProblems(ethers, p.tx, s, p.terms.ownerHex41);
  if (problems.length) throw Error('the wallet did not return the built transaction signed by the owner: ' + problems.join('; '));
  p.signed = { ...p.tx, signature: [String(s.signature[0]).replace(/^0x/i, '')] };
  log({ event: 'signed', planId: p.terms.planId, txID: p.tx.txID });
  return { planId: p.terms.planId, txID: p.tx.txID, recovered: toBase58(recoverTxSigner(ethers, p.tx.txID, p.signed.signature[0])), broadcastEnabled };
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

/** Evidence from the confirmed transaction, its event logs and the resulting chain state, read back from Nile. */
async function evidence(x) {
  const out = [];
  const add = (name, pass, detail = null) => out.push({ name, pass, detail });
  const t = x.terms;
  const account = normalizeTronAddress(t.accountHex41);
  const tx = await chain.http('wallet/gettransactionbyid', { value: x.txID });
  const mismatch = compareDirectTransaction(ethers, tx, t);
  const route = t.route === ROUTE_CREATE ? 'factory.createAndExecute, signers / threshold / salt' : 'account.execute';
  add(`transaction is the plan (owner → ${route}, calls / checks, no TRX)`, mismatch === null, mismatch);
  const sigs = Array.isArray(tx?.signature) ? tx.signature : [];
  add('only signature recovers to the owner', sigs.length === 1 && recoverTxSigner(ethers, x.txID, sigs[0]) === t.ownerHex41, sigs.length === 1 ? toBase58(recoverTxSigner(ethers, x.txID, sigs[0]) ?? t.ownerHex41) : `${sigs.length} signatures`);
  add('plan hash recomputed from stored terms', computeMetaMaskPlanHash(ethers, t) === x.planHash);

  const info = await chain.http('wallet/gettransactioninfobyid', { value: x.txID });
  const logs = Array.isArray(info?.log) ? info.log : [];
  const topic = (l, i) => '0x' + String(l.topics?.[i] ?? '').toLowerCase();
  const from = (l, a) => '41' + String(l.address ?? '').toLowerCase().replace(/^41(?=[0-9a-f]{40}$)/, '') === a.hex41;
  const word = (hex41) => ethers.zeroPadValue(toEvm(hex41), 32).toLowerCase();
  const submitter = t.route === ROUTE_CREATE ? factory : normalizeTronAddress(t.ownerHex41);
  const executed = logs.filter((l) => from(l, account) && topic(l, 0) === EXECUTED_TOPIC);
  add(`account emitted Executed once, submitter ${t.route === ROUTE_CREATE ? 'the factory' : 'the owner'}`, executed.length === 1 && topic(executed[0], 3) === word(submitter.hex41), `${executed.length} event(s)`);
  if (t.route === ROUTE_CREATE) {
    const createdLogs = logs.filter((l) => from(l, factory) && topic(l, 0) === ACCOUNT_CREATED_TOPIC && topic(l, 1) === word(account.hex41));
    const creator = createdLogs.length === 1 ? '41' + ethers.AbiCoder.defaultAbiCoder().decode(['address'], '0x' + createdLogs[0].data)[0].slice(2).toLowerCase() : null;
    add('factory emitted AccountCreated for the account with creator = owner', creator === t.ownerHex41, creator ? toBase58(creator) : `${createdLogs.length} event(s)`);
    const deployed = (await hasCode(account)) && (await view(factory, AF, 'isAccount', [toEvm(account.hex41)])) === true;
    add('account deployed at the predicted address and factory.isAccount', deployed, account.base58);
  }
  const weight = BigInt(await view(account, ACC, 'signerWeight', [k1SignerIdOf(t.ownerHex41)]));
  const threshold = BigInt(await view(account, ACC, 'threshold'));
  add(`signerWeight(owner) = ${k1WeightIn(t.signers, t.ownerHex41)}, threshold = ${t.threshold}`, weight === k1WeightIn(t.signers, t.ownerHex41) && threshold === BigInt(t.threshold), `${weight} / ${threshold}`);
  const allowance = BigInt(await view(usdt, ERC20, 'allowance', [toEvm(account.hex41), toEvm(permit2.hex41)]));
  add('allowance(account → Permit2) = uint256 max', allowance === UINT256_MAX, allowanceText(allowance));
  const [amount, expiration] = await view(permit2, P2, 'allowance', [toEvm(account.hex41), toEvm(usdt.hex41), toEvm(node.hex41)]);
  add('Permit2.allowance(account, USDT, node) = plan amount / expiration', BigInt(amount) === BigInt(t.amount) && BigInt(expiration) === BigInt(t.expiration), `${usdtText(amount)}, ${expiration}`);
  return out;
}

async function broadcast(b) {
  if (!broadcastEnabled) throw Error('the server was started without --enable-broadcast; nothing is sent');
  const p = requirePending(b);
  if (!p.signed) throw Error('sign this plan in MetaMask first');
  if (state.executions[p.terms.planId]) throw Error('this plan was already sent; plans are sent at most once');
  const open = unresolved();
  if (open) throw Error(`execution ${open.txID} is ${open.status}; resolve it with “查链”, do not resend`);
  const deployed = await hasCode(normalizeTronAddress(p.terms.accountHex41));
  if (deployed !== (p.terms.route === ROUTE_EXECUTE)) throw Error(`the account is ${deployed ? 'already deployed' : 'not deployed'}; request a new plan`);
  const sim = await chain.simulate(p.terms.ownerHex41, p.call.targetHex41, DIRECT[p.terms.route], p.call.method, p.call.args);
  if (!sim.ok) throw Error(`simulation refused: ${sim.reason}`);
  const x = { planId: p.terms.planId, planHash: p.planHash, terms: p.terms, txID: p.tx.txID, status: 'BROADCASTING', recordedAt: new Date().toISOString() };
  state.executions[x.planId] = x;
  saveState();
  const signedTx = p.signed;
  pending = null;
  log({ event: 'broadcast', planId: x.planId, txID: x.txID });
  const sent = await chain.broadcastOnce(signedTx);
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
    if (s.status === 'SUCCESS') x.evidence = await evidence(x);
  } else if (x.status === 'BROADCASTING' || x.status === 'UNKNOWN') {
    x.status = s.status === 'PENDING' ? 'PENDING' : x.status;
  }
  saveState();
  return { chain: s.status, ...publicExecutions().find((e) => e.planId === x.planId) };
}

const JS = 'text/javascript; charset=utf-8';
const staticRoutes = {
  '/': [path.join(here, 'nile-metamask-account.html'), 'text/html; charset=utf-8'],
  '/nile-metamask-account.mjs': [path.join(here, 'nile-metamask-account.mjs'), JS],
  '/vendor/metamask-tron-adapter.mjs': [ADAPTER_FILE, JS],
};
const securityHeaders = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  // https: only for the wallet adapter's optional remote wallet-config lookup (it falls back to built-in values).
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' https:; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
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
const postRoutes = { '/plan': plan, '/signed': signed, '/broadcast': broadcast, '/recheck': recheck };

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
        return sendJson(res, 200, await route(JSON.parse(await readBody(req, 64 * 1024))));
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
    if (url.pathname === '/config.json') return sendJson(res, 200, publicConfig());
    if (url.pathname === '/facts') return sendJson(res, 200, await facts(url.searchParams.get('owner') ? ownerOf(url.searchParams.get('owner')) : null));
    const route = staticRoutes[url.pathname];
    if (!route) return res.writeHead(404).end();
    res.writeHead(200, { ...securityHeaders, 'Content-Type': route[1] });
    return res.end(req.method === 'HEAD' ? undefined : fs.readFileSync(route[0]));
  } catch (e) {
    return sendJson(res, 500, { error: e?.message ?? String(e) });
  }
});

server.listen(port, host, () => {
  console.log(`Nile MetaMask account page on ${ORIGIN}/ (factory ${factory.base58}; the EOA sends and pays; broadcast ${broadcastEnabled ? 'ENABLED' : 'disabled'})`);
});
