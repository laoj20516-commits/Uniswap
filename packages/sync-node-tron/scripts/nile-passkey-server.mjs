import {walletCsp as csp,staticWalletCsp} from './wallet-page-security.mjs';
import {createControlPairing} from './local-wallet-control-pairing.mjs';
import {createLocalControl} from './local-wallet-control.mjs';
// Local Nile page for a real browser passkey on SyncAccount. The browser creates a P-256 passkey (rpId
// "localhost"); the server derives the counterfactual account (passkey weight 1, optional K1 recovery address
// weight 1, threshold 1) on the deployed SyncAccountFactory, then for each step builds the exact digest, has the
// page sign it with navigator.credentials.get, checks the assertion (type, challenge, origin, rpIdHash, UP+UV,
// signature against the registered key) and simulates the call on Nile:
//   create   createAndExecuteWithSignatures: deploy the account + approve(Permit2, max), post-check the allowance
//   fund     the relayer sends 1 USDT to the account (plain TRC-20 transfer)
//   permit   TRC-1271: Permit2 SignatureTransfer signed by the passkey, submitted through node.syncWithPermit → ops
//   execute  (account already deployed) executeWithSignatures: exact-allowance approve + Permit2.approve, same plan
//            model as nile-wallet-execute; may be repeated (each plan at most once). Threshold 1 → passkey alone.
//            The same step also carries signer administration (action ADD_K1_SIGNER / REMOVE_K1_SIGNER /
//            SET_THRESHOLD): addSigner / removeSigner / setThreshold are onlySelf, so the plan is one account →
//            account call, with post-checks on the signer weight and the threshold (signer-admin-core.mjs).
//            EXTERNAL_ALLOWANCE_TRANSFER moves A → B through A's two-layer Permit2 grant to S; DIRECT_ALLOWANCE_TRANSFER
//            moves A → B with USDT.transferFrom on A's direct USDT.approve(S, max) (direct-allowance-core.mjs).
//            A's own approve transactions are built here and only signed in TronLink.
// /native = /wallet-transfer (WALLET_USDT_TRANSFER in native-permission-service.mjs): no SyncAccount / Permit2 / new key /
// permission update — A (a plain single-key wallet, unlocked in TronLink) signs A → USDT.transfer(B, amount) with its own
// key under the default owner permission; R checks the signed bytes, delegates resources, submits them without adding a
// signature, confirms the Transfer event and reclaims, ledgered in the same sponsor store.
// /local-wallet (SERVER_OWNER_USDT_TRANSFER): the same owner-permission transfer, but A's K1 key is held by this
// process; a local passkey only gates login, and each "确认转账" click inside that session authorizes exactly one
// transfer (POST /local-wallet/transfers; no per-transfer WebAuthn). No TronLink, K, business permission, SyncAccount,
// Permit2 or P256Native. Configure once with `node scripts/local-wallet-admin.mjs setup-web` (key file + NILE_LOCAL_WALLET_OWNER*);
// a broken configuration disables only /local-wallet. Daily /local-wallet never accepts a private key.
// WebAuthn origin policy: when the manifest's factory build has createAccountWithWebAuthn, the account is created with
// a policy (rpId "localhost", origin of this page) inside its CREATE2 initcode. Before every signature the allowed
// origins come from the account's on-chain webAuthnPolicy (or, before deployment, from that initcode policy) and the
// assertion is checked with the contract's prefix rule. A v1 account (SyncAccount v1.0) has no on-chain origin policy;
// the page then says so and only checks this page's origin locally.
// Only with --enable-broadcast does the relayer (the Nile-only deployer key in ../tron-policy/.env, never
// printed) send a step, once: the txID is recorded first and an unknown outcome is resolved from the chain.
// Loopback only, Nile only. State (public keys, addresses, txIDs) lives in cache/nile-passkey-state.json.
// `--instance <name> --port <port>` runs an isolated test instance (local-wallet-instance.mjs): its own A config, key
// directory, database, state, log and init token; only Nile / R settings are shared. One broadcasting process per R.
//
//   node scripts/nile-passkey-server.mjs [--port 8792] [--enable-broadcast] [--instance <name> --port <port>]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createHash, createPublicKey, randomBytes, verify as cryptoVerify } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { NILE, appendsOneSignature } from './gov-core.mjs';
import { TRANSFER_TOKENS } from './msig-core.mjs';
import { MAX_UINT256, PERMIT2_ABI, TRC20_ABI, USER_CALL_MAX_WINDOW_MS, checkUserCallTx, nonceFromBytes, nonceUnused, nonceWord, permit2DomainSeparator, permitTransferTypedData, syncWithPermitCalldata } from './approve-core.mjs';
import {
  SCHEME_WEBAUTHN,
  SIGNER_KIND_K1,
  SIGNER_KIND_P256,
  encodeSignatures,
  encodeWebAuthnAuth,
  executedEventProblem,
  hashExecute,
  hashMessage,
  p256LowS,
  p256SignerIdOf,
  encodePolicyTuples,
  predictAccountAddress,
  webAuthnOriginHash,
  webAuthnPolicyInit,
  webAuthnRpIdHash,
  webAuthnSignedBytes,
} from './account-core.mjs';
import { COSE_ES256, assertionProblems, p256KeyFromSpki, p256SignatureFromDer } from './passkey-core.mjs';
import {
  buildAllowanceChecks,
  buildExactAllowanceCalls,
  computePlanHash,
  executeWithSignaturesCalldata,
  k1SignerIdOf,
} from './wallet-execute-core.mjs';
import { SIGNER_ACTIONS, buildSignerAdminPlan, compareSignerAdminTransaction, computeSignerPlanHash } from './signer-admin-core.mjs';
import {
  AGENT_ACTIONS,
  AGENT_GRANT_ACTION,
  AGENT_REVOKE_ACTION,
  AGENT_REVOKE_ALL_ACTION,
  buildAgentGrantPlan,
  buildAgentRevokeAllPlan,
  buildAgentRevokePlan,
  compareAgentGrantTransaction,
  computeAgentGrantPlanHash,
  findGrantedEvent,
  revokeCheckHashFromGrant,
} from './agent-grant-core.mjs';
import { AGENT_REGISTRY_ABI } from './local-agent-registry.mjs';
import {
  V11_PASSKEY_SLOTS,
  clearV11PasskeySlot,
  loadV11Registration,
  markV11PasskeyProved,
  normalizeV11PasskeySlot,
  upsertV11PasskeySlot,
  v11RegistrationStatus,
  v11SlotSpki,
  writeV11RegistrationFill,
} from './v11-passkey-registration.mjs';
import {
  V11_ADOPT_PINNED_ACCOUNT,
  V11_ADOPT_PINNED_SIGNER,
  assertV11AdoptPins,
  buildV11AdoptedState,
  describeV11CredentialAlignment,
  persistThenCommitAdoption,
  verifyV11AdoptOnChain,
} from './v11-account-adopt-core.mjs';
import { writeJsonAtomic } from './account-v11-create-core.mjs';
import { AGENT_BIND } from './agent-bind-core.mjs';
import {
  EXTERNAL_TRANSFER_ACTION,
  MAX_PERMIT2_EXPIRATION,
  PERMIT2_EXTERNAL_ABI,
  PERMIT_SINGLE_DEADLINE_SECONDS,
  UNLIMITED_PERMIT2_AMOUNT,
  buildExternalTransferCall,
  buildExternalTransferChecks,
  checkPermitSingleForRelay,
  compareExternalTransferTransaction,
  computeExternalPlanHash,
  expectedAllowanceAfterPermit,
  isLayer1Max,
  isLayer2Unlimited,
  layer1ApproveCalldata,
  layer1ApprovePlan,
  permitSingleCalldata,
  permitSingleTypedData,
  tronPermitSingleTypedData,
} from './external-allowance-core.mjs';
import {
  DIRECT_TRANSFER_ACTION,
  buildDirectTransferCall,
  buildDirectTransferChecks,
  compareDirectTransferTransaction,
  computeDirectPlanHash,
  classifyOwnerApproveBroadcast,
  directApproveCalldata,
  directApprovePlan,
  directRevokePlan,
  directTransferLogProblem,
  isDirectMax,
} from './direct-allowance-core.mjs';
import { BANDWIDTH_MODES, DEFAULT_SPONSOR_HOLD_MS, normalizeBandwidthMode } from './resource-sponsor-core.mjs';
import { createResourceSponsor } from './resource-sponsor-service.mjs';
import { openSponsorStore } from './resource-sponsor-store.mjs';
import { createSponsorRecovery } from './resource-sponsor-recovery.mjs';
import { createNativePermissionEvidence, createNativePermissionService } from './native-permission-service.mjs';
import { parseCookieHeader, sessionCookieHeader } from './local-wallet-core.mjs';
import { openLocalWalletStore } from './local-wallet-store.mjs';
import { createLocalWalletAuth } from './local-wallet-auth.mjs';
import { createLocalWalletService } from './local-wallet-service.mjs';
import { LOCAL_WALLET_POST, authorizeLocalWalletPost } from './local-wallet-routes.mjs';
import { LEASE_RENEW_MS, LEASE_TTL_MS, bootstrapLocalWalletIdentity } from './local-wallet-setup.mjs';
import { defaultAcl } from './local-wallet-keyfile.mjs';
import { TRONLINK_LOCKED_MESSAGE, createTronlinkUnlockRuntime } from './local-wallet-tronlink-runtime.mjs';
import { createOriginalNativeUnlockManager } from './local-wallet-original-native.mjs';
import { createTronlinkPasskeyManager } from './local-wallet-tronlink-passkey.mjs';
import { TRONLINK_LIMITS, TRONLINK_UNLOCK_FAILED_MESSAGE } from './local-wallet-tronlink-source.mjs';
import { instanceOwnerConfigProblems, parseServerArgs, resolveInstancePaths } from './local-wallet-instance.mjs';
import { RELAYER_LOCK_HEARTBEAT_MS, acquireRelayerBroadcastLock, relayerLockDir } from './relayer-broadcast-lock.mjs';
import { IMPLEMENTATION_SLOT, NILE_HOST, buildDir, createChain, deploymentBuildId, loadArtifacts, readEnvValue, root, toEvm } from './chain.mjs';

const require = createRequire(import.meta.url);
const { TronWeb } = require('tronweb');
const { ethers } = require('ethers');
const { normalizeTronAddress } = require('./tron-address.cjs');

const here = path.dirname(fileURLToPath(import.meta.url));
let port;
let broadcastEnabled;
let passwordOnly = false;
let paths;
try {
  let instance;
  ({ port, broadcastEnabled, instance, passwordOnly = false } = parseServerArgs(process.argv.slice(2)));
  paths = resolveInstancePaths({ root, instance });
  if (paths.instance) fs.mkdirSync(paths.dir, { recursive: true });
} catch (e) {
  console.error('REFUSED: ' + e.message);
  process.exit(2);
}
const shownPath = (file) => (path.relative(root, file).startsWith('..') ? file : path.relative(root, file));

const RP_ID = 'localhost';
const HOST_HEADER = `${RP_ID}:${port}`;
const ORIGIN = `http://${HOST_HEADER}`;
const ORIGIN_HASH = webAuthnOriginHash(ethers, ORIGIN);
const RP_ID_HASH = webAuthnRpIdHash(ethers, RP_ID);
const FEE_LIMIT = 200_000_000;
/** feeLimit for A's own USDT.approve; keep non-zero — sponsorship covers burn via delegated resources. */
const LAYER1_FEE_LIMIT = 100_000_000;
const AMOUNT = 1_000_000n;
const CREATE_DEADLINE_SECONDS = 15 * 60;
const PERMIT_DEADLINE_SECONDS = 15 * 60;
const EXECUTE_DEADLINE_SECONDS = 15 * 60;
const PERMIT2_EXPIRATION_SECONDS = 24 * 60 * 60;
const MAGIC_1271 = '0x1626ba7e';
/** Shared Nile / R settings; A's settings come from OWNER_ENV_FILE (the same file only for the default instance). */
const ENV_FILE = paths.sharedEnvFile;
const OWNER_ENV_FILE = paths.ownerEnvFile;
const STATE_FILE = paths.stateFile;
const SPONSOR_DB_FILE = paths.dbFile;
const SPONSOR_RECOVERY_INTERVAL_MS = 30_000;
const SPONSOR_HOLD_MS = DEFAULT_SPONSOR_HOLD_MS;
const LOG_FILE = paths.logFile;
/** Cookies on localhost are not port-scoped: each instance needs its own session cookie name. */
const LOCAL_WALLET_SESSION_COOKIE = paths.sessionCookie;
const LOCAL_WALLET_INIT_TOKEN_FILE = paths.initTokenFile;
const LOCAL_WALLET_HOLDER = `server:${process.pid}:${randomBytes(4).toString('hex')}`;
/** When false, approve-prepare skips R→A delegation (A may burn TRX for energy/bandwidth). */
const RESOURCE_SPONSOR_ENABLED = (readEnvValue(ENV_FILE, 'NILE_RESOURCE_SPONSOR') ?? '1') !== '0';
/** Saved on each new task; STAKED_POOL_ONLY: A's free bandwidth never counts, R delegates BANDWIDTH instead. */
const SPONSOR_BANDWIDTH_MODE = normalizeBandwidthMode(readEnvValue(ENV_FILE, 'NILE_SPONSOR_BANDWIDTH_MODE') ?? BANDWIDTH_MODES.STAKED_POOL_ONLY);
if (!SPONSOR_BANDWIDTH_MODE) throw Error(`NILE_SPONSOR_BANDWIDTH_MODE must be one of ${Object.values(BANDWIDTH_MODES).join(' | ')}`);

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const accountManifestFile = path.join(root, 'nile-account-manifest.local.json');
const syncManifestFile = path.join(root, 'nile-sync-manifest.local.json');
for (const f of [accountManifestFile, syncManifestFile]) if (!fs.existsSync(f)) throw Error(`Missing ${path.basename(f)}`);
const accountManifest = readJson(accountManifestFile);
const syncManifest = readJson(syncManifestFile);
if (accountManifest.chainId !== NILE.chainId || syncManifest.chainId !== NILE.chainId) throw Error('manifests are not for Nile');

const usdt = TRANSFER_TOKENS.nile.find((t) => t.symbol === 'USDT');
/** Legacy factory pins from nile-account-manifest (TF2GG…). §8b adopt switches these to the v11 factory. */
let factory = normalizeTronAddress(accountManifest.hex41.factory);
let implementation = normalizeTronAddress(accountManifest.hex41.implementation);
const permit2 = normalizeTronAddress(syncManifest.hex41.permit2);
const node = normalizeTronAddress(syncManifest.hex41.spender);
let accountBuildDir = buildDir(deploymentBuildId({ manifestFile: accountManifestFile }));
const readBuild = (name) => readJson(path.join(accountBuildDir, name + '.json'));
let ACC = new ethers.Interface(readBuild('SyncAccount').abi);
let AF = new ethers.Interface(readBuild('SyncAccountFactory').abi);
let proxyBytecode = '0x' + readBuild('TRC1967Proxy').evm.bytecode.object.replace(/^0x/, '');
let POLICY_FACTORY = AF.getFunction('createAndExecuteWithSignaturesAndWebAuthn') !== null;
const V11_FACTORY_MANIFEST_FILE = path.join(root, 'nile-account-v11-manifest.local.json');
const V11_INSTANCE_FILE = path.join(root, 'nile-account-v11-instance.local.json');
const AGENT_GRANT_DRAFT_FILE = path.join(root, 'cache', 'nile-agent-grant-draft.TCbZ6avoQM3isTbw1AbyU5598aze5aibwd.json');

function applyAccountFactoryPins({ factoryHex41, implementationHex41, buildId }) {
  factory = normalizeTronAddress(factoryHex41);
  implementation = normalizeTronAddress(implementationHex41);
  accountBuildDir = buildDir(buildId);
  ACC = new ethers.Interface(readBuild('SyncAccount').abi);
  AF = new ethers.Interface(readBuild('SyncAccountFactory').abi);
  proxyBytecode = '0x' + readBuild('TRC1967Proxy').evm.bytecode.object.replace(/^0x/, '');
  POLICY_FACTORY = AF.getFunction('createAndExecuteWithSignaturesAndWebAuthn') !== null;
}

/** Assignment-only switch to artifacts already loaded by loadV11FactoryArtifacts (no IO, cannot half-fail). */
function applyLoadedFactoryArtifacts(artifacts) {
  factory = artifacts.factory;
  implementation = artifacts.implementation;
  accountBuildDir = buildDir(artifacts.buildId);
  ACC = artifacts.ACC;
  AF = artifacts.AF;
  proxyBytecode = artifacts.proxyBytecode;
  POLICY_FACTORY = artifacts.POLICY_FACTORY;
}

/** Temporary factory/account ABIs for adopt preflight — does not mutate working factory/ACC/AF. */
function loadV11FactoryArtifacts({ factoryHex41, implementationHex41, buildId }) {
  const dir = buildDir(buildId);
  const read = (name) => readJson(path.join(dir, name + '.json'));
  const ACC_TMP = new ethers.Interface(read('SyncAccount').abi);
  const AF_TMP = new ethers.Interface(read('SyncAccountFactory').abi);
  return {
    factory: normalizeTronAddress(factoryHex41),
    implementation: normalizeTronAddress(implementationHex41),
    ACC: ACC_TMP,
    AF: AF_TMP,
    proxyBytecode: '0x' + read('TRC1967Proxy').evm.bytecode.object.replace(/^0x/, ''),
    POLICY_FACTORY: AF_TMP.getFunction('createAndExecuteWithSignaturesAndWebAuthn') !== null,
    buildId,
  };
}
const POLICY_VIEW = new ethers.Interface(['function webAuthnPolicy(bytes32 signerId) view returns (bytes32 rpIdHash, bytes32[] originHashes)']);
const nodeArtifacts = loadArtifacts(deploymentBuildId({ manifestFile: syncManifestFile }));
const NODE = nodeArtifacts.SyncEngineV2.iface;
const ERC20 = new ethers.Interface([...TRC20_ABI, 'function transfer(address to, uint256 amount) returns (bool)', 'function decimals() view returns (uint8)']);
const P2 = new ethers.Interface(PERMIT2_ABI);
const usdtTextStatic = (units) => `${ethers.formatUnits(units, usdt.decimals)} USDT`;
const CALL_TEXT = {
  ERC20_APPROVE_ZERO: () => `USDT.approve(Permit2, 0)：先清零（现有额度既不是 0 也不是 ${usdtTextStatic(AMOUNT)}）`,
  ERC20_APPROVE_PERMIT2: () => `USDT.approve(Permit2, ${usdtTextStatic(AMOUNT)})`,
  PERMIT2_APPROVE: (t) => `Permit2.approve(USDT, 节点 ${node.base58}, ${usdtTextStatic(AMOUNT)}, 到期 ${new Date(Number(t.expiration) * 1000).toISOString()})`,
  PERMIT2_TRANSFER_FROM: (t) => `Permit2.transferFrom(原钱包 ${normalizeTronAddress(t.ownerHex41).base58}, 收款人 ${normalizeTronAddress(t.recipientHex41).base58}, ${usdtTextStatic(t.amount)}, USDT)`,
  TOKEN_TRANSFER_FROM: (t) => `USDT.transferFrom(原钱包 ${normalizeTronAddress(t.ownerHex41).base58}, 收款人 ${normalizeTronAddress(t.recipientHex41).base58}, ${usdtTextStatic(t.amount)})，由 S 作为 msg.sender 调用`,
};
const P2_EXT = new ethers.Interface(PERMIT2_EXTERNAL_ABI);
const errors = new ethers.Interface(
  [...new Map([...ACC.fragments, ...AF.fragments, ...NODE.fragments].filter((f) => f.type === 'error').map((f) => [f.format('sighash'), f.format('full')])).values()],
);

const apiKey = readEnvValue(ENV_FILE, 'TRONGRID_API_KEY');
const headers = apiKey ? { 'TRON-PRO-API-KEY': apiKey } : {};
const chain = createChain({ host: NILE_HOST, expectedChainId: NILE.chainId, headers, errors });
let signer = null;
let relayer = normalizeTronAddress(accountManifest.hex41.deployer);
let relayerLock = null;
if (broadcastEnabled) {
  const key = readEnvValue(ENV_FILE, 'NILE_DEPLOYER_PRIVATE_KEY') ?? '';
  if (!/^[0-9a-fA-F]{64}$/.test(key)) throw Error('NILE_DEPLOYER_PRIVATE_KEY in ../tron-policy/.env must be 64 hex characters');
  relayer = normalizeTronAddress(TronWeb.address.fromPrivateKey(key));
  try {
    relayerLock = acquireRelayerBroadcastLock({ dir: relayerLockDir(), relayerBase58: relayer.base58, instance: paths.instance, port });
  } catch (e) {
    console.error('REFUSED: ' + (e?.message ?? String(e)));
    process.exit(2);
  }
  process.once('exit', () => relayerLock?.release());
  // Another process may broadcast with R once the lock is not ours; every R transaction is stored before it is
  // sent, so stopping here is recovered on the next start.
  setInterval(() => {
    let ok = false;
    try { ok = relayerLock.heartbeat(); } catch { /* vanished between check and touch */ }
    if (ok) return;
    console.error('REFUSED: R 的广播锁已不属于本进程（文件被删除或被接管）；停止服务，避免两个进程用同一个 R 广播');
    process.exit(3);
  }, RELAYER_LOCK_HEARTBEAT_MS).unref();
  signer = new TronWeb({ fullHost: NILE_HOST, headers, privateKey: key });
}
// R defaults to the relayer: the same ordinary TRON address stakes once, then delegates to A for A's own approve.
// Without R's key (no --enable-broadcast) tasks are still recorded but not sponsored.
const sponsorStore = openSponsorStore({ file: SPONSOR_DB_FILE });
const resourceSponsor = createResourceSponsor({
  chain,
  signer,
  provider: relayer,
  store: sponsorStore,
  readAllowance: async (ownerHex41, spenderHex41, tokenHex41) => BigInt(await chain.view(tokenHex41, ERC20, 'allowance', [toEvm(ownerHex41), toEvm(spenderHex41)])),
  ownerEvidence: createNativePermissionEvidence({ chain, ethers }),
  config: {
    enabled: RESOURCE_SPONSOR_ENABLED,
    feeLimit: LAYER1_FEE_LIMIT,
    windowMs: USER_CALL_MAX_WINDOW_MS,
    energyMarginBps: Number(readEnvValue(ENV_FILE, 'NILE_RESOURCE_ENERGY_MARGIN_BPS') ?? 2000),
    bandwidthMarginBps: Number(readEnvValue(ENV_FILE, 'NILE_RESOURCE_BANDWIDTH_MARGIN_BPS') ?? 1000),
    maxEnergySponsorSun: readEnvValue(ENV_FILE, 'NILE_RESOURCE_MAX_ENERGY_SUN'),
    maxBandwidthSponsorSun: readEnvValue(ENV_FILE, 'NILE_RESOURCE_MAX_BANDWIDTH_SUN'),
    holdMs: SPONSOR_HOLD_MS,
  },
  log: (entry) => log(entry),
  // Server-held-key transfers are re-sent only while this process holds the local-wallet identity lease.
  ownerRebroadcastAllowed: (op) => op.kind !== 'SERVER_TRANSFER' || localWalletLeaseHeld(),
});

/** Serialises sponsor-ledger work between request handlers and the recovery timer (requests wait, not 409). */
let sponsorChain = Promise.resolve();
const withSponsorLock = (work) => {
  const run = sponsorChain.then(work, work);
  sponsorChain = run.catch(() => {});
  return run;
};
/** Filled once local-wallet boots: sync plan states after recovery cancels idle resource tasks. */
let afterSponsorRecovery = async () => {};
const sponsorRecovery = createSponsorRecovery({
  store: sponsorStore,
  service: resourceSponsor,
  holdMs: SPONSOR_HOLD_MS,
  withLock: withSponsorLock,
  log: (entry) => log(entry),
  afterRun: (out) => afterSponsorRecovery(out),
});
// TronLink wallet transfer (/native, /wallet-transfer): A signs its own USDT transfer with its own key under the default
// owner permission in TronLink; R only adds sponsored resources and submits the signed bytes.
const nativePermission = createNativePermissionService({
  chain,
  store: sponsorStore,
  resourceSponsor,
  provider: relayer,
  usdt,
  ethers,
  toAddress: (raw, label) => tronAddressOrThrow(raw, label),
  readTokenBalance: async (hex41) => BigInt(await chain.view(usdt.hex41, ERC20, 'balanceOf', [toEvm(hex41)])),
  readTokenDecimals: async () => Number(await chain.view(usdt.hex41, ERC20, 'decimals', [])),
  assertNetwork: () => chain.assertChain(),
  config: {
    chainId: NILE.chainId,
    feeLimit: LAYER1_FEE_LIMIT,
    windowMs: USER_CALL_MAX_WINDOW_MS,
    bandwidthMode: SPONSOR_BANDWIDTH_MODE,
    energyMarginBps: Number(readEnvValue(ENV_FILE, 'NILE_RESOURCE_ENERGY_MARGIN_BPS') ?? 2000),
    bandwidthMarginBps: Number(readEnvValue(ENV_FILE, 'NILE_RESOURCE_BANDWIDTH_MARGIN_BPS') ?? 1000),
    transferBandwidthMarginPoints: Number(readEnvValue(ENV_FILE, 'NILE_RESOURCE_TRANSFER_BANDWIDTH_MARGIN_POINTS') ?? 3),
    broadcastEnabled,
  },
  log: (entry) => log(entry),
});
for (let attempt = 1; ; attempt += 1) {
  try {
    await chain.assertChain();
    break;
  } catch (e) {
    if (attempt === 3 || /chain id/.test(e?.message ?? '')) {
      console.error('REFUSED: cannot confirm the Nile chain id: ' + (e?.message ?? String(e)));
      process.exit(2);
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
}

let state = fs.existsSync(STATE_FILE) ? readJson(STATE_FILE) : null;
if (state && !state.executions) state.executions = {};
if (state?.accountSource === 'v11-instance' && fs.existsSync(V11_FACTORY_MANIFEST_FILE)) {
  const v11m = readJson(V11_FACTORY_MANIFEST_FILE);
  applyAccountFactoryPins({
    factoryHex41: v11m.hex41.factory,
    implementationHex41: v11m.hex41.implementation,
    buildId: v11m.buildId,
  });
}
const pending = {};
const saveState = () => {
  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, (k, v) => (typeof v === 'bigint' ? v.toString() : v), 2) + '\n');
};
const log = (entry) => fs.appendFileSync(LOG_FILE, JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const fromEvm = (evm) => normalizeTronAddress('41' + String(evm).slice(2).toLowerCase());
const view = (target, iface, method, args = []) => chain.view(target.hex41, iface, method, args);
const nowSeconds = async () => Math.floor((await chain.latestBlock()).timestampMs / 1000);
const usdtText = (units) => `${ethers.formatUnits(units, usdt.decimals)} USDT`;
const account = () => {
  if (!state?.account) throw Error('register a passkey first');
  return normalizeTronAddress(state.account.hex41);
};
const accountDeployed = async () => (await chain.runtimeHash(account().hex41)) !== null;
const callTuples = (calls) => calls.map((c) => [toEvm(c.targetHex41), c.value, c.data]);
const checkTuples = (checks) => checks.map((k) => [toEvm(k.targetHex41), k.data, k.resultHash]);
const unresolvedExecution = () => Object.values(state?.executions ?? {}).find((x) => x.txID && !['SUCCESS', 'FAILED', 'REFUSED'].includes(x.status));
const isSignerPlan = (t) => SIGNER_ACTIONS.includes(t?.action);
const isAgentPlan = (t) => AGENT_ACTIONS.includes(t?.action);
const isExternalPlan = (t) => t?.action === EXTERNAL_TRANSFER_ACTION;
const isDirectPlan = (t) => t?.action === DIRECT_TRANSFER_ACTION;
const isOwnerTransferPlan = (t) => isExternalPlan(t) || isDirectPlan(t);
const planHashOf = (t) => {
  if (isSignerPlan(t)) return computeSignerPlanHash(ethers, t);
  if (isAgentPlan(t)) return computeAgentGrantPlanHash(ethers, t);
  if (isExternalPlan(t)) return computeExternalPlanHash(ethers, t);
  if (isDirectPlan(t)) return computeDirectPlanHash(ethers, t);
  return computePlanHash(ethers, t);
};
const registryManifestFile = path.join(root, 'nile-agent-registry-manifest.local.json');
const registryManifest = fs.existsSync(registryManifestFile) ? readJson(registryManifestFile) : null;
const agentRegistry = registryManifest ? normalizeTronAddress(registryManifest.base58.registry) : null;
const REG = new ethers.Interface(AGENT_REGISTRY_ABI);
const publicExecutions = () => Object.values(state?.executions ?? {}).map((x) => ({
  planId: x.planId, action: x.terms?.action ?? 'ALLOWANCE',
  signer: isSignerPlan(x.terms) && x.terms.action !== 'SET_THRESHOLD' ? normalizeTronAddress(x.terms.signerHex41).base58 : undefined,
  owner: isOwnerTransferPlan(x.terms) || isAgentPlan(x.terms) ? normalizeTronAddress(x.terms.ownerHex41).base58 : undefined,
  recipient: isOwnerTransferPlan(x.terms) ? normalizeTronAddress(x.terms.recipientHex41).base58 : undefined,
  amount: isOwnerTransferPlan(x.terms) ? usdtText(x.terms.amount) : undefined,
  agentId: isAgentPlan(x.terms) ? x.terms.agentId : undefined,
  expectedGrantId: x.terms?.expectedGrantId != null ? String(x.terms.expectedGrantId) : undefined,
  grantedGrantId: x.grantedGrantId ?? null,
  planHash: x.planHash, txID: x.txID, status: x.status, energy: x.energy ?? null, evidence: x.evidence ?? null,
}));
const signerList = async (a) => {
  const [ids, kinds, weights] = await view(a, ACC, 'getSigners');
  return ids.map((id, i) => {
    const kind = Number(kinds[i]) === SIGNER_KIND_K1 ? 'K1' : Number(kinds[i]) === SIGNER_KIND_P256 ? 'P256' : String(kinds[i]);
    const label = kind === 'K1' ? fromEvm('0x' + String(id).slice(-40)).base58 : String(id).toLowerCase() === state.passkey.signerId.toLowerCase() ? '本页 passkey' : String(id);
    return { kind, signer: label, weight: String(weights[i]) };
  });
};

async function facts() {
  const out = { relayer: relayer.base58, broadcastEnabled, registered: !!state?.passkey };
  out.ops = fromEvm(await view(node, NODE, 'ops')).base58;
  out.nodeVersion = await view(node, NODE, 'version');
  out.opsUsdt = usdtText(await view(usdt, ERC20, 'balanceOf', [toEvm(normalizeTronAddress(out.ops).hex41)]));
  out.relayerTrx = Number((await chain.getAccount(relayer.hex41))?.balance ?? 0) / 1e6;
  if (state?.account) {
    const a = account();
    out.account = a.base58;
    out.deployed = await accountDeployed();
    out.accountUsdt = usdtText(await view(usdt, ERC20, 'balanceOf', [toEvm(a.hex41)]));
    const allowance = BigInt(await view(usdt, ERC20, 'allowance', [toEvm(a.hex41), toEvm(permit2.hex41)]));
    out.permit2Allowance = allowance === MAX_UINT256 ? 'max' : usdtText(allowance);
    const [p2Amount, p2Exp, p2Nonce] = await view(permit2, P2, 'allowance', [toEvm(a.hex41), toEvm(usdt.hex41), toEvm(node.hex41)]);
    out.permit2AllowanceToNode = { amount: usdtText(p2Amount), expiration: Number(p2Exp) ? new Date(Number(p2Exp) * 1000).toISOString() : '0', nonce: String(p2Nonce) };
    if (out.deployed) {
      out.nonce = String(await view(a, ACC, 'nonce'));
      out.threshold = String(await view(a, ACC, 'threshold'));
      out.isAccount = await view(factory, AF, 'isAccount', [toEvm(a.hex41)]);
      out.passkeyWeight = String(await view(a, ACC, 'signerWeight', [state.passkey.signerId]));
      out.totalWeight = String(await view(a, ACC, 'totalWeight'));
      out.signers = await signerList(a);
    }
    out.executions = publicExecutions();
    if (state.externalOwner) {
      const o = normalizeTronAddress(state.externalOwner.hex41);
      const layer1 = BigInt(await view(usdt, ERC20, 'allowance', [toEvm(o.hex41), toEvm(permit2.hex41)]));
      const [amt, exp, n] = await view(permit2, P2, 'allowance', [toEvm(o.hex41), toEvm(usdt.hex41), toEvm(a.hex41)]);
      out.externalOwner = o.base58;
      out.externalLayer1 = isLayer1Max(layer1) ? 'max' : usdtText(layer1);
      out.externalLayer2 = {
        amount: BigInt(amt) === UNLIMITED_PERMIT2_AMOUNT ? 'uint160.max' : usdtText(amt),
        expiration: BigInt(exp) === MAX_PERMIT2_EXPIRATION ? 'uint48.max' : (Number(exp) ? new Date(Number(exp) * 1000).toISOString() : '0'),
        nonce: String(n),
        unlimited: isLayer2Unlimited({ amount: amt, expiration: exp }),
      };
    }
    if (state.directOwner) {
      const o = normalizeTronAddress(state.directOwner.hex41);
      const direct = BigInt(await view(usdt, ERC20, 'allowance', [toEvm(o.hex41), toEvm(a.hex41)]));
      out.directOwner = o.base58;
      out.directAllowance = isDirectMax(direct) ? 'max' : usdtText(direct);
      out.directOwnerUsdt = usdtText(await view(usdt, ERC20, 'balanceOf', [toEvm(o.hex41)]));
      out.directApproveTx = await settleDirectApprove();
    }
  }
  return out;
}

const publicState = () => (state ? {
  passkey: { credentialId: state.passkey.credentialId, signerId: state.passkey.signerId },
  recovery: state.recovery?.base58 ?? null, threshold: state.threshold, account: state.account.base58,
  accountSource: state.accountSource ?? 'legacy-register',
  adoptedAt: state.adoptedAt ?? null,
  createTxID: state.createTxID ?? state.steps?.create?.txID ?? null,
  externalOwner: state.externalOwner?.base58 ?? null,
  directOwner: state.directOwner?.base58 ?? null,
  directApproveTx: state.directApproveTx ?? null,
  steps: state.steps, executions: publicExecutions(),
} : null);
const publicConfig = () => ({
  broadcastEnabled, origin: ORIGIN, rpId: RP_ID, chainId: NILE.chainId, amount: usdtText(AMOUNT),
  factory: factory.base58, implementation: implementation.base58, permit2: permit2.base58, node: node.base58, usdt: usdt.base58,
  relayer: relayer.base58, state: publicState(),
  agentGrantFeeLimitSun: FEE_LIMIT,
  agentGrantFeeLimitTrx: FEE_LIMIT / 1e6,
  v11Adopt: {
    pinnedAccount: V11_ADOPT_PINNED_ACCOUNT,
    pinnedSignerId: V11_ADOPT_PINNED_SIGNER,
    adopted: state?.accountSource === 'v11-instance',
    // Credential alignment is filled in publicConfigAfterReady / callers that need live §0 vs working views
    // use /v11/account/adopt-status. Keep config.json small; mismatch UI reads adopt-status.
  },
  resourceSponsor: {
    enabled: resourceSponsor.enabled,
    provider: resourceSponsor.provider.base58,
  },
});

async function register(b) {
  if (state?.passkey) throw Error(`a passkey is already registered in ${shownPath(STATE_FILE)}; reset it first (only before the account exists)`);
  if (Number(b?.algorithm) !== COSE_ES256) throw Error('passkey algorithm is not ES256 (P-256)');
  const credentialId = String(b?.credentialId ?? '');
  if (!/^[A-Za-z0-9_-]{16,1366}$/.test(credentialId)) throw Error('credentialId must be base64url');
  const spki = Buffer.from(String(b?.spki ?? ''), 'base64url');
  const { qx, qy } = p256KeyFromSpki(spki.toString('hex'));
  createPublicKey({ key: spki, format: 'der', type: 'spki' });
  let recovery = null;
  if (b?.recovery) {
    recovery = normalizeTronAddress(String(b.recovery).trim());
    if (!recovery || /^410{40}$/.test(recovery.hex41)) throw Error('recovery address is not a TRON address');
  }
  const signerId = p256SignerIdOf(ethers, { qx, qy });
  const signers = [[SIGNER_KIND_P256, ethers.ZeroAddress, qx, qy, 1]];
  if (recovery) signers.push([SIGNER_KIND_K1, toEvm(recovery.hex41), ethers.ZeroHash, ethers.ZeroHash, 1]);
  const salt = ethers.hexlify(randomBytes(32));
  const webAuthnPolicies = POLICY_FACTORY ? [webAuthnPolicyInit(ethers, { signerId, rpId: RP_ID, origins: [ORIGIN] })] : undefined;
  const predicted = predictAccountAddress({ factoryHex41: factory.hex41, implementationHex41: implementation.hex41, signers, threshold: 1n, webAuthnPolicies, salt, proxyBytecode, ethers });
  const onChain = fromEvm(
    webAuthnPolicies
      ? await view(factory, AF, 'predictAccountWithWebAuthn', [signers, 1, encodePolicyTuples(webAuthnPolicies), salt])
      : await view(factory, AF, 'predictAccount', [signers, 1, salt]),
  );
  if (onChain.hex41 !== predicted.hex41) throw Error(`local prediction ${predicted.base58} differs from the factory's ${onChain.base58}`);
  state = {
    version: 1, chainId: NILE.chainId, factoryHex41: factory.hex41,
    passkey: { credentialId, spki: spki.toString('hex'), qx, qy, signerId },
    recovery: recovery ? { hex41: recovery.hex41, base58: recovery.base58 } : null,
    threshold: 1, salt, signers, webAuthnPolicies: webAuthnPolicies ?? null,
    account: { hex41: predicted.hex41, base58: predicted.base58 }, steps: {}, executions: {},
    registeredAt: new Date().toISOString(),
  };
  saveState();
  log({ event: 'register', account: predicted.base58, signerId });
  return publicConfig();
}

function reset() {
  if (!state) return publicConfig();
  if (Object.keys(state.steps).length) throw Error('a transaction was already recorded for this account; keep the state');
  fs.renameSync(STATE_FILE, STATE_FILE.replace(/\.json$/, `.discarded-${Date.now()}.json`));
  state = null;
  for (const k of Object.keys(pending)) delete pending[k];
  return publicConfig();
}

function v11Doc() {
  return loadV11Registration({ rpId: RP_ID, origin: ORIGIN });
}

function v11RegisterStatus() {
  const doc = v11Doc();
  return {
    ...v11RegistrationStatus(doc),
    slotsMeta: V11_PASSKEY_SLOTS,
    note: '单主 Passkey = Windows Hello；完成注册和本人 UV 签名核对即可。历史备用记录保留，不作为创建签名人。',
    recoveryOwner: 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd',
    recoveryNotice: 'A 是代理授权的恢复控制者。A 可通过 Registry setController / revokeAll 恢复代理授权；不能恢复旧 SyncAccount 的控制权或资产。',
    next: '主 Passkey 注册并完成本人 UV prove 后，用 create-draft --fill 生成单签名人账户创建审阅稿；不部署、不广播',
  };
}

function v11RegisterSlot(b) {
  if(b?.role!=='primary-windows-hello')throw Error('only the primary Windows Hello Passkey is required; backup registration is disabled');
  const slot = normalizeV11PasskeySlot({
    role: b?.role,
    credentialId: b?.credentialId,
    spkiBase64url: b?.spki,
    algorithm: b?.algorithm,
    rpId: RP_ID,
    origin: ORIGIN,
    attachment: b?.authenticatorAttachment ?? null,
  });
  const doc = upsertV11PasskeySlot(v11Doc(), slot);
  const written = writeV11RegistrationFill(doc);
  log({ event: 'v11-register-slot', role: slot.role, signerId: slot.signerId });
  return { ...written.status, role: slot.role, signerId: slot.signerId, qx: slot.qx, qy: slot.qy };
}

function v11RegisterClear(b) {
  const doc = clearV11PasskeySlot(v11Doc(), b?.role || 'primary-windows-hello');
  const written = writeV11RegistrationFill(doc);
  log({ event: 'v11-register-clear', role: b?.role ?? 'all' });
  return written.status;
}

function v11ProvePrepare(b) {
  const role = String(b?.role ?? '');
  const doc = v11Doc();
  const slot = (doc.passkeys ?? []).find((p) => p.role === role);
  if (!slot) throw Error(`slot ${role} is not registered yet`);
  const challenge = '0x' + randomBytes(32).toString('hex');
  pending.v11Prove = { role, credentialId: slot.credentialId, challenge, originHashes: [ORIGIN_HASH], spkiHex: v11SlotSpki(slot), expiresAt:Date.now()+120000 };
  // Only public qx/qy are recovered from the registration record; no private key is read.
  return { role, challenge, credentialId: slot.credentialId, rpId: RP_ID };
}

function v11RegisterSlotKeepingSpki(b) { return v11RegisterSlot(b); }

function v11ProveAssert(b) {
  const p = pending.v11Prove;
  if (!p || p.role !== String(b?.role ?? '') || Date.now()>=p.expiresAt) throw Error('prepare prove for this slot first (challenge expired or missing)');
  const current=v11Doc().passkeys.find(slot=>slot.role===p.role);
  if(!current||current.credentialId!==p.credentialId||v11SlotSpki(current)!==p.spkiHex)throw Error('registered credential changed; prepare prove again');
  if (String(b?.credentialId) !== p.credentialId) throw Error('assertion is from another passkey');
  const authenticatorData = '0x' + Buffer.from(String(b?.authenticatorData ?? ''), 'base64url').toString('hex');
  const clientDataJSON = Buffer.from(String(b?.clientDataJSON ?? ''), 'base64url').toString('utf8');
  const problems = assertionProblems(ethers, { authenticatorData, clientDataJSON, challenge: p.challenge, originHashes: p.originHashes, rpId: RP_ID });
  if (problems.length) throw Error('assertion refused: ' + problems.join('; '));
  const der = Buffer.from(String(b?.signature ?? ''), 'base64url');
  const signed = Buffer.from(ethers.getBytes(webAuthnSignedBytes(ethers, { authenticatorData, clientDataJSON })));
  if (!cryptoVerify('sha256', signed, { key: createPublicKey({ key: Buffer.from(p.spkiHex, 'hex'), format: 'der', type: 'spki' }), dsaEncoding: 'der' }, der)) {
    throw Error('signature does not verify against the registered passkey');
  }
  const doc = markV11PasskeyProved(v11Doc(), { role: p.role, credentialId: p.credentialId });
  const written = writeV11RegistrationFill(doc);
  delete pending.v11Prove;
  log({ event: 'v11-prove', role: p.role });
  return { ...written.status, role: p.role, proved: true };
}

function v11AdoptStatus() {
  const hasInstance = fs.existsSync(V11_INSTANCE_FILE);
  const hasFactory = fs.existsSync(V11_FACTORY_MANIFEST_FILE);
  const primary = (v11Doc().passkeys ?? []).find((p) => p.role === 'primary-windows-hello') ?? null;
  const credentials = describeV11CredentialAlignment({
    primary,
    workingPasskey: state?.passkey ?? null,
    workingAccountBase58: state?.account?.base58 ?? null,
  });
  return {
    adopted: state?.accountSource === 'v11-instance',
    workingAccount: state?.account?.base58 ?? null,
    workingSignerId: state?.passkey?.signerId ?? null,
    accountSource: state?.accountSource ?? (state ? 'legacy-register' : null),
    pinnedAccount: V11_ADOPT_PINNED_ACCOUNT,
    pinnedSignerId: V11_ADOPT_PINNED_SIGNER,
    instanceFile: hasInstance ? shownPath(V11_INSTANCE_FILE) : null,
    factoryManifestFile: hasFactory ? shownPath(V11_FACTORY_MANIFEST_FILE) : null,
    primaryRegistered: !!primary,
    primaryProved: typeof primary?.provedAt === 'string' && Number.isFinite(Date.parse(primary.provedAt)),
    primarySignerId: primary?.signerId ?? null,
    registrationCredential: credentials.registrationCredential,
    workingCredential: credentials.workingCredential,
    credentialsAligned: credentials.credentialsAligned,
    credentialsMismatch: credentials.credentialsMismatch,
    credentialsWarning: credentials.warning,
    feeLimitSun: FEE_LIMIT,
    feeLimitTrx: FEE_LIMIT / 1e6,
    note: 'Adopt switches this page from legacy TF2GG / 0x7105… state to reviewed TUXU… + 0x9ca6…; legacy state is archived, not deleted. AGENT_GRANT requires adopt first. §0 re-register does not replace the working Passkey.',
  };
}

async function v11AdoptAccount(b) {
  if (b?.confirm !== true) throw Error('set confirm:true to adopt the reviewed SyncAccount v1.1 (archives current working state)');
  if (!fs.existsSync(V11_INSTANCE_FILE)) throw Error(`missing ${path.basename(V11_INSTANCE_FILE)}`);
  if (!fs.existsSync(V11_FACTORY_MANIFEST_FILE)) throw Error(`missing ${path.basename(V11_FACTORY_MANIFEST_FILE)}`);
  const instance = readJson(V11_INSTANCE_FILE);
  const factoryManifest = readJson(V11_FACTORY_MANIFEST_FILE);
  const primary = (v11Doc().passkeys ?? []).find((p) => p.role === 'primary-windows-hello');
  if (!primary) throw Error('register and UV-prove the primary Windows Hello Passkey in §0 first');
  const pins = assertV11AdoptPins({ instance, factoryManifest, primary, expectedOrigin: ORIGIN });
  const alreadyAdopted = state?.accountSource === 'v11-instance'
    && state.account?.base58 === pins.accountBase58
    && String(state.passkey?.signerId).toLowerCase() === pins.signerId.toLowerCase();
  if (!alreadyAdopted && unresolvedExecution()) {
    throw Error('resolve the open execution before adopting a different working account');
  }

  // Verify against temporary ABIs/addresses first. Do not touch working factory/ACC/AF until checks pass.
  const artifacts = loadV11FactoryArtifacts({
    factoryHex41: pins.factoryHex41,
    implementationHex41: pins.implementationHex41,
    buildId: factoryManifest.buildId ?? instance.buildId,
  });
  const live = await verifyV11AdoptOnChain({
    chain,
    ACC: artifacts.ACC,
    AF: artifacts.AF,
    pins,
    expectedRpIdHash: RP_ID_HASH,
    expectedOriginHash: ORIGIN_HASH,
    implementationSlot: IMPLEMENTATION_SLOT,
    signerKindP256: SIGNER_KIND_P256,
    toEvmFn: toEvm,
    registryCheck: agentRegistry
      ? { registryHex41: agentRegistry.hex41, REG, ownerHex41: AGENT_BIND.ownerHex41 }
      : null,
  });

  if (alreadyAdopted) {
    // Reaffirm working pins only after re-verification succeeded.
    applyLoadedFactoryArtifacts(artifacts);
    log({ event: 'v11-adopt-reverify', account: pins.accountBase58, signerId: pins.signerId });
    return {
      ok: true,
      idempotent: true,
      verified: live,
      ...v11AdoptStatus(),
      webAuthnPolicy: { rpId: RP_ID, origin: pins.origin, originCount: 1 },
      message: 'already adopted this v1.1 account; live pins and WebAuthn policy re-verified',
    };
  }

  const tag = state?.account?.base58 ? `from-${state.account.base58.slice(0, 8)}` : 'legacy';
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const archivePath = STATE_FILE.replace(/\.json$/, `.archived-${tag}-${stamp}.json`);
  const hadState = fs.existsSync(STATE_FILE);
  const archived = hadState
    ? {
      archivedTo: shownPath(archivePath),
      previousAccount: state?.account?.base58 ?? null,
      previousSignerId: state?.passkey?.signerId ?? null,
      previousAccountSource: state?.accountSource ?? 'legacy-register',
    }
    : null;
  const adoptedAt = new Date().toISOString();
  const nextState = buildV11AdoptedState({
    pins,
    spkiHex: v11SlotSpki(primary),
    chainId: NILE.chainId,
    archivedFrom: archived,
    adoptedAt,
  });
  // Mark create as established so §8b buttons share the same "account ready" gate as a legacy create step.
  nextState.steps.create = {
    status: 'SUCCESS',
    txID: pins.createTxID,
    note: 'adopted reviewed SyncAccount v1.1 instance; create was already on chain',
    recordedAt: adoptedAt,
  };
  persistThenCommitAdoption({
    stateFile: STATE_FILE,
    nextState,
    writeAtomic: (file, value) => writeJsonAtomic(file, value),
    copyFile: (from, to) => fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL),
    removeFile: (file) => fs.rmSync(file, { force: true }),
    exists: (file) => fs.existsSync(file),
    archivePath,
    commit: () => {
      state = nextState;
      applyLoadedFactoryArtifacts(artifacts);
    },
  });
  for (const k of Object.keys(pending)) delete pending[k];
  log({
    event: 'v11-adopt',
    account: pins.accountBase58,
    signerId: pins.signerId,
    factory: pins.factoryBase58,
    archivedTo: archived?.archivedTo ?? null,
  });
  return {
    ok: true,
    idempotent: false,
    verified: live,
    ...v11AdoptStatus(),
    archived,
    webAuthnPolicy: { rpId: RP_ID, origin: pins.origin, originCount: 1 },
    message: 'Adopted SyncAccount v1.1 for §8b; legacy working state archived',
  };
}

function agentGrantDraftFill() {
  if (!fs.existsSync(AGENT_GRANT_DRAFT_FILE)) throw Error(`missing grant draft ${shownPath(AGENT_GRANT_DRAFT_FILE)}`);
  const draft = readJson(AGENT_GRANT_DRAFT_FILE);
  if (draft?.kind !== 'syncnode-agent-grant-draft') throw Error('grant draft kind mismatch');
  const grant = draft.step2Grant?.grant ?? {};
  return {
    source: shownPath(AGENT_GRANT_DRAFT_FILE),
    status: draft.status,
    owner: draft.owner ?? grant.owner ?? null,
    agentId: draft.agentId ?? grant.agentId ?? null,
    recipient: typeof grant.recipient === 'string' ? grant.recipient.split(' ')[0] : (draft.recipient?.split?.(' ')[0] ?? null),
    maxAmount: String(grant.maxAmount ?? draft.maxAmount ?? '1000000'),
    validitySeconds: Number(draft.validitySeconds ?? 86400),
    epoch: String(grant.epoch ?? draft.registry?.epochOfOwner ?? ''),
    expectedGrantId: String(draft.agentRegistryConfig?.grantId ?? '1').replace(/\s*\(.*$/, ''),
    token: usdt.base58,
    tokenHex41: usdt.hex41,
    feeLimitSun: Number(draft.step2Grant?.feeLimitSun ?? FEE_LIMIT),
    feeLimitTrx: Number(draft.step2Grant?.feeLimit?.trx ?? FEE_LIMIT / 1e6),
    controller: draft.controller?.base58 ?? null,
    note: 'Fill-only: does not sign, broadcast, or enable auto-exec. Recompute notBefore/notAfter/nonce/digest at prepare time.',
  };
}

/**
 * Origins the contract will accept for this passkey, decided before anything is signed. Refuses when the on-chain
 * policy would make the WebAuthn signature fail (no policy, other rpId, this page's origin not listed).
 */
async function allowedOrigins(a) {
  if (await accountDeployed()) {
    const version = String(await view(a, ACC, 'version'));
    if (version.startsWith('SyncAccount v1.0')) {
      return { originHashes: [ORIGIN_HASH], source: `${version}：链上没有 origin 策略，只在本地核对 ${ORIGIN}` };
    }
    const [rpIdHash, originHashes] = await view(a, POLICY_VIEW, 'webAuthnPolicy', [state.passkey.signerId]);
    const hashes = [...originHashes].map((h) => String(h).toLowerCase());
    if (hashes.length === 0) throw Error('the account has no on-chain WebAuthn policy for this passkey; its WebAuthn signatures would be rejected');
    if (String(rpIdHash).toLowerCase() !== RP_ID_HASH) throw Error(`on-chain policy rpIdHash is not sha256("${RP_ID}")`);
    if (!hashes.includes(ORIGIN_HASH)) throw Error(`on-chain policy does not allow ${ORIGIN}`);
    return { originHashes: hashes, source: `链上 webAuthnPolicy（${hashes.length} 个 origin，含 ${ORIGIN}）` };
  }
  const policy = state.webAuthnPolicies?.find((p) => p.signerId === state.passkey.signerId);
  if (policy) return { originHashes: policy.originHashes, source: `将随账户初始化写入的策略（rpId ${RP_ID}，origin ${ORIGIN}）` };
  return { originHashes: [ORIGIN_HASH], source: `v1 工厂创建的账户没有链上 origin 策略，只在本地核对 ${ORIGIN}` };
}

async function prepare(b) {
  const p = await prepareStep(b);
  const step = String(b?.step);
  let origins;
  try {
    origins = await allowedOrigins(account());
  } catch (e) {
    delete pending[step];
    throw e;
  }
  pending[step].originHashes = origins.originHashes;
  p.summary.WebAuthn来源 = origins.source;
  return p;
}

async function prepareStep(b) {
  const step = String(b?.step);
  const a = account();
  if (step === 'create') {
    if (await accountDeployed()) throw Error('the account already exists');
    const calls = [{ targetHex41: usdt.hex41, value: 0n, data: ERC20.encodeFunctionData('approve', [toEvm(permit2.hex41), MAX_UINT256]) }];
    const checks = [{ targetHex41: usdt.hex41, data: ERC20.encodeFunctionData('allowance', [toEvm(a.hex41), toEvm(permit2.hex41)]), resultHash: ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(['uint256'], [MAX_UINT256])) }];
    const deadline = (await nowSeconds()) + CREATE_DEADLINE_SECONDS;
    const digest = hashExecute(ethers, { chainId: NILE.chainId, accountHex41: a.hex41, calls, checks, nonce: 0n, deadline });
    pending.create = { challenge: digest, calls, checks, deadline };
    return {
      challenge: digest,
      summary: {
        签名内容: 'SyncAccount Execute（TIP-712 摘要）',
        账户: `${a.base58}（尚未部署，由工厂 ${factory.base58} 在同一笔交易中部署）`,
        调用: `USDT ${usdt.base58}.approve(Permit2 ${permit2.base58}, 无限)`,
        后置校验: 'allowance(账户, Permit2) = 无限，否则整笔回滚',
        nonce: '0',
        截止: new Date(deadline * 1000).toISOString(),
        digest,
      },
    };
  }
  if (step === 'permit') {
    if (!(await accountDeployed())) throw Error('create the account first');
    const balance = BigInt(await view(usdt, ERC20, 'balanceOf', [toEvm(a.hex41)]));
    if (balance < AMOUNT) throw Error(`account holds ${usdtText(balance)}; fund it first`);
    if (BigInt(await view(usdt, ERC20, 'allowance', [toEvm(a.hex41), toEvm(permit2.hex41)])) < AMOUNT) throw Error('account has no Permit2 allowance');
    if ((await view(permit2, P2, 'DOMAIN_SEPARATOR')) !== permit2DomainSeparator(ethers, { chainId: NILE.chainId, permit2Hex41: permit2.hex41 })) throw Error('Permit2 DOMAIN_SEPARATOR differs from the local computation');
    const ops = fromEvm(await view(node, NODE, 'ops'));
    const nonce = nonceFromBytes(new Uint8Array(randomBytes(32)));
    if (!nonceUnused(await view(permit2, P2, 'nonceBitmap', [toEvm(a.hex41), nonceWord(nonce)]), nonce)) throw Error('random Permit2 nonce already used; retry');
    const deadline = (await nowSeconds()) + PERMIT_DEADLINE_SECONDS;
    const typed = permitTransferTypedData({ chainId: NILE.chainId, permit2Hex41: permit2.hex41, tokenHex41: usdt.hex41, amount: AMOUNT, spenderHex41: node.hex41, nonce, deadline });
    const permitDigest = ethers.TypedDataEncoder.hash(typed.domain, typed.types, typed.message);
    const challenge = hashMessage(ethers, { chainId: NILE.chainId, accountHex41: a.hex41, hash: permitDigest });
    if ((await view(a, ACC, 'hashMessage', [permitDigest])) !== challenge) throw Error('account.hashMessage differs from the local SyncAccountMessage digest');
    pending.permit = { challenge, typed, permitDigest, opsHex41: ops.hex41 };
    return {
      challenge,
      summary: {
        签名内容: 'SyncAccountMessage(Permit2 PermitTransferFrom 摘要)，供 Permit2 经 TRC-1271 调用账户 isValidSignature 验证',
        账户: a.base58,
        授权: `节点 ${node.base58} 可在截止前从账户一次性转走 ${usdtText(AMOUNT)}（USDT ${usdt.base58}）`,
        去向: `ops ${ops.base58}（syncWithPermit 固定转给 ops）`,
        permit2Nonce: nonce.toString(),
        截止: new Date(deadline * 1000).toISOString(),
        permitDigest,
        digest: challenge,
      },
    };
  }
  if (step === 'execute') {
    if (!(await accountDeployed())) throw Error('create the account first');
    const open = unresolvedExecution();
    if (open) throw Error(`execution ${open.txID} is ${open.status}; resolve it with “查链” before a new plan`);
    const a = account();
    const now = await nowSeconds();
    const nonce = BigInt(await view(a, ACC, 'nonce'));
    const threshold = BigInt(await view(a, ACC, 'threshold'));
    const weight = BigInt(await view(a, ACC, 'signerWeight', [state.passkey.signerId]));
    if (weight === 0n) throw Error('registered passkey is not a signer of this account');
    if (weight < threshold) throw Error(`passkey weight ${weight} is below the threshold ${threshold}`);
    const action = String(b?.action ?? 'ALLOWANCE');
    if (action === EXTERNAL_TRANSFER_ACTION) return prepareExternalTransfer(b, { a, now, nonce, threshold, weight });
    if (action === DIRECT_TRANSFER_ACTION) return prepareDirectTransfer(b, { a, now, nonce, threshold, weight });
    if (AGENT_ACTIONS.includes(action)) return prepareAgentGrantPlan(b, { a, now, nonce, threshold, weight, action });
    if (action !== 'ALLOWANCE') return prepareSignerPlan(b, { a, now, nonce, threshold, weight, action });
    const currentErc20Allowance = BigInt(await view(usdt, ERC20, 'allowance', [toEvm(a.hex41), toEvm(permit2.hex41)]));
    const [, , permit2Nonce] = await view(permit2, P2, 'allowance', [toEvm(a.hex41), toEvm(usdt.hex41), toEvm(node.hex41)]);
    const expiration = BigInt(now + PERMIT2_EXPIRATION_SECONDS);
    const deadline = now + EXECUTE_DEADLINE_SECONDS;
    const base = { tokenHex41: usdt.hex41, permit2Hex41: permit2.hex41, spenderHex41: node.hex41, amount: AMOUNT, expiration };
    const calls = buildExactAllowanceCalls(ethers, { ...base, currentErc20Allowance });
    const checks = buildAllowanceChecks(ethers, { ...base, accountHex41: a.hex41, permit2Nonce: BigInt(permit2Nonce) });
    // controllerHex41 is hashed into the plan; passkey has no TRON address, so the account itself is the plan scope.
    const terms = {
      planId: randomBytes(16).toString('hex'), chainId: NILE.chainId, controllerHex41: a.hex41, accountHex41: a.hex41,
      ...base, nonce, deadline, calls, checks,
    };
    const digest = hashExecute(ethers, { chainId: NILE.chainId, accountHex41: a.hex41, calls, checks, nonce, deadline });
    if ((await view(a, ACC, 'hashExecute', [callTuples(calls), checkTuples(checks), nonce, deadline])) !== digest) throw Error('account.hashExecute differs from the local TIP-712 digest');
    const planHash = computePlanHash(ethers, terms);
    pending.execute = { challenge: digest, terms, planHash, digest, calls, checks, deadline };
    log({ event: 'plan', step: 'execute', planId: terms.planId, planHash, nonce: String(nonce), calls: calls.map((c) => c.kind) });
    return {
      challenge: digest,
      planId: terms.planId,
      planHash,
      summary: {
        签名内容: 'SyncAccount Execute（TIP-712 摘要），由账户 executeWithSignatures 执行；passkey 单独即可达到门槛 1',
        账户: a.base58,
        签名人: `本页 passkey（P-256，权重 ${weight}，门槛 ${threshold}）`,
        调用: calls.map((c, i) => `${i + 1}. ${CALL_TEXT[c.kind](terms)}`),
        后置校验: [
          `allowance(账户, Permit2) = ${usdtText(AMOUNT)}`,
          `Permit2.allowance(账户, USDT, 节点) = (${usdtText(AMOUNT)}, 到期 ${expiration}, nonce ${permit2Nonce})`,
          '任一项不符整笔回滚',
        ],
        现有额度: `账户给 Permit2：${currentErc20Allowance === MAX_UINT256 ? 'max' : usdtText(currentErc20Allowance)}`,
        不转出代币: '没有 transfer，也不带 TRX',
        nonce: nonce.toString(),
        截止: new Date(deadline * 1000).toISOString(),
        digest,
        planHash,
      },
    };
  }
  throw Error('unknown step');
}

async function prepareExternalTransfer(b, { a, now, nonce, threshold, weight }) {
  const owner = normalizeTronAddress(String(b?.owner ?? state.externalOwner?.base58 ?? '').trim());
  if (!owner || /^410{40}$/.test(owner.hex41)) throw Error('owner A is not a TRON address');
  const recipient = normalizeTronAddress(String(b?.recipient ?? '').trim());
  if (!recipient || /^410{40}$/.test(recipient.hex41)) throw Error('recipient B is not a TRON address');
  if (owner.hex41 === recipient.hex41) throw Error('recipient B must differ from owner A');
  const amountRaw = String(b?.amount ?? '').trim();
  if (!/^\d+$/.test(amountRaw)) throw Error('amount must be a decimal integer string of token units (no float)');
  const amount = BigInt(amountRaw);
  if (amount <= 0n || amount >= UNLIMITED_PERMIT2_AMOUNT) throw Error('amount must be a finite positive uint160');

  const layer1 = BigInt(await view(usdt, ERC20, 'allowance', [toEvm(owner.hex41), toEvm(permit2.hex41)]));
  if (!isLayer1Max(layer1)) throw Error(`USDT.allowance(A, Permit2) is ${layer1 === 0n ? '0' : usdtText(layer1)}; set it to uint256.max first`);
  const [p2Amount, p2Exp, p2Nonce] = await view(permit2, P2, 'allowance', [toEvm(owner.hex41), toEvm(usdt.hex41), toEvm(a.hex41)]);
  if (!isLayer2Unlimited({ amount: p2Amount, expiration: p2Exp })) {
    throw Error(`Permit2.allowance(A, USDT, S) is not unlimited (amount ${p2Amount}, expiration ${p2Exp}); complete the PermitSingle grant first`);
  }
  const ownerBal = BigInt(await view(usdt, ERC20, 'balanceOf', [toEvm(owner.hex41)]));
  if (ownerBal < amount) throw Error(`owner A holds ${usdtText(ownerBal)}; need ${usdtText(amount)}`);
  const recipientBefore = BigInt(await view(usdt, ERC20, 'balanceOf', [toEvm(recipient.hex41)]));

  const call = buildExternalTransferCall(ethers, {
    fromHex41: owner.hex41, toHex41: recipient.hex41, amount, tokenHex41: usdt.hex41, permit2Hex41: permit2.hex41,
  });
  const checks = buildExternalTransferChecks(ethers, {
    ownerHex41: owner.hex41, accountHex41: a.hex41, tokenHex41: usdt.hex41, permit2Hex41: permit2.hex41,
    recipientHex41: recipient.hex41, recipientBalanceAfter: recipientBefore + amount, permit2Nonce: BigInt(p2Nonce),
  });
  const deadline = now + EXECUTE_DEADLINE_SECONDS;
  const terms = {
    planId: randomBytes(16).toString('hex'), chainId: NILE.chainId, action: EXTERNAL_TRANSFER_ACTION,
    ownerHex41: owner.hex41, accountHex41: a.hex41, recipientHex41: recipient.hex41,
    tokenHex41: usdt.hex41, permit2Hex41: permit2.hex41, amount, nonce, deadline, calls: [call], checks,
  };
  const digest = hashExecute(ethers, { chainId: NILE.chainId, accountHex41: a.hex41, calls: terms.calls, checks: terms.checks, nonce, deadline });
  if ((await view(a, ACC, 'hashExecute', [callTuples(terms.calls), checkTuples(terms.checks), nonce, deadline])) !== digest) {
    throw Error('account.hashExecute differs from the local TIP-712 digest');
  }
  const planHash = computeExternalPlanHash(ethers, terms);
  pending.execute = { challenge: digest, terms, planHash, digest, calls: terms.calls, checks: terms.checks, deadline };
  state.externalOwner = { hex41: owner.hex41, base58: owner.base58 };
  saveState();
  log({ event: 'plan', step: 'execute', action: EXTERNAL_TRANSFER_ACTION, planId: terms.planId, planHash, nonce: String(nonce), owner: owner.base58, recipient: recipient.base58, amount: amount.toString() });
  return {
    challenge: digest,
    planId: terms.planId,
    planHash,
    action: EXTERNAL_TRANSFER_ACTION,
    summary: {
      签名内容: 'SyncAccount Execute（TIP-712 摘要）：S 用已有的 A→S 长期额度从 A 划转到 B；不再请求 A 签名',
      账户S: a.base58,
      原钱包A: owner.base58,
      收款人B: recipient.base58,
      签名人: `本页 passkey（P-256，权重 ${weight}，门槛 ${threshold}）`,
      调用: [`1. ${CALL_TEXT.PERMIT2_TRANSFER_FROM(terms)}`],
      后置校验: [
        `Permit2.allowance(A, USDT, S) 仍为 (uint160.max, uint48.max, nonce ${p2Nonce})`,
        `balanceOf(B) = ${usdtText(recipientBefore + amount)}`,
        '任一项不符整笔回滚',
      ],
      第一层: 'USDT.allowance(A, Permit2) = max（已核对）',
      第二层: 'Permit2.allowance(A, USDT, S) = 无限（已核对；划转不扣减）',
      nonce: nonce.toString(),
      截止: new Date(deadline * 1000).toISOString(),
      digest,
      planHash,
    },
  };
}

const tronAddressOrThrow = (raw, label) => {
  const t = normalizeTronAddress(String(raw ?? '').trim());
  if (!t || /^410{40}$/.test(t.hex41)) throw Error(`${label} is not a TRON address`);
  return t;
};

async function prepareDirectTransfer(b, { a, now, nonce, threshold, weight }) {
  const owner = tronAddressOrThrow(b?.owner ?? state.directOwner?.base58, 'owner A');
  const recipient = tronAddressOrThrow(b?.recipient, 'recipient B');
  if (owner.hex41 === recipient.hex41) throw Error('recipient B must differ from owner A');
  if (owner.hex41 === a.hex41 || recipient.hex41 === a.hex41) throw Error('A and B must not be the SyncAccount S itself');
  const amountRaw = String(b?.amount ?? '').trim();
  if (!/^\d+$/.test(amountRaw)) throw Error('amount must be a decimal integer string of token units (no float)');
  const amount = BigInt(amountRaw);
  if (amount <= 0n || amount >= MAX_UINT256) throw Error('amount must be a finite positive uint256');

  const allowance = BigInt(await view(usdt, ERC20, 'allowance', [toEvm(owner.hex41), toEvm(a.hex41)]));
  if (allowance < amount) throw Error(`USDT.allowance(A, S) is ${allowance === 0n ? '0' : usdtText(allowance)}; complete USDT.approve(S, max) in 「直接授权 S」 first`);
  const ownerBalanceBefore = BigInt(await view(usdt, ERC20, 'balanceOf', [toEvm(owner.hex41)]));
  if (ownerBalanceBefore < amount) throw Error(`owner A holds ${usdtText(ownerBalanceBefore)}; need ${usdtText(amount)}`);
  const recipientBalanceBefore = BigInt(await view(usdt, ERC20, 'balanceOf', [toEvm(recipient.hex41)]));

  const call = buildDirectTransferCall(ethers, { fromHex41: owner.hex41, toHex41: recipient.hex41, amount, tokenHex41: usdt.hex41 });
  const checks = buildDirectTransferChecks(ethers, {
    ownerHex41: owner.hex41, recipientHex41: recipient.hex41, tokenHex41: usdt.hex41, amount, ownerBalanceBefore, recipientBalanceBefore,
  });
  const deadline = now + EXECUTE_DEADLINE_SECONDS;
  const terms = {
    planId: randomBytes(16).toString('hex'), chainId: NILE.chainId, action: DIRECT_TRANSFER_ACTION,
    ownerHex41: owner.hex41, accountHex41: a.hex41, recipientHex41: recipient.hex41, tokenHex41: usdt.hex41,
    amount, ownerBalanceBefore, recipientBalanceBefore, nonce, deadline, calls: [call], checks,
  };
  const digest = hashExecute(ethers, { chainId: NILE.chainId, accountHex41: a.hex41, calls: terms.calls, checks: terms.checks, nonce, deadline });
  if ((await view(a, ACC, 'hashExecute', [callTuples(terms.calls), checkTuples(terms.checks), nonce, deadline])) !== digest) {
    throw Error('account.hashExecute differs from the local TIP-712 digest');
  }
  const planHash = computeDirectPlanHash(ethers, terms);
  pending.execute = { challenge: digest, terms, planHash, digest, calls: terms.calls, checks: terms.checks, deadline };
  state.directOwner = { hex41: owner.hex41, base58: owner.base58 };
  saveState();
  log({ event: 'plan', step: 'execute', action: DIRECT_TRANSFER_ACTION, planId: terms.planId, planHash, nonce: String(nonce), owner: owner.base58, recipient: recipient.base58, amount: amount.toString() });
  return {
    challenge: digest,
    planId: terms.planId,
    planHash,
    action: DIRECT_TRANSFER_ACTION,
    summary: {
      签名内容: 'SyncAccount Execute（TIP-712 摘要）：S 用 A 直接给 S 的 USDT 额度，从 A 划转到 B；不经过 Permit2，不再请求 A 签名',
      账户S: a.base58,
      原钱包A: owner.base58,
      收款人B: recipient.base58,
      签名人: `本页 passkey（P-256，权重 ${weight}，门槛 ${threshold}）`,
      调用: [`1. ${CALL_TEXT.TOKEN_TRANSFER_FROM(terms)}`],
      后置校验: [
        `balanceOf(A) = ${usdtText(ownerBalanceBefore - amount)}（现为 ${usdtText(ownerBalanceBefore)}）`,
        `balanceOf(B) = ${usdtText(recipientBalanceBefore + amount)}（现为 ${usdtText(recipientBalanceBefore)}）`,
        '任一项不符整笔回滚；签名到广播之间 A 或 B 余额有变动也会回滚，需要重新签',
      ],
      直接额度: `USDT.allowance(A, S) = ${isDirectMax(allowance) ? 'max' : usdtText(allowance)}（已核对 ≥ 划转金额）`,
      nonce: nonce.toString(),
      截止: new Date(deadline * 1000).toISOString(),
      digest,
      planHash,
    },
  };
}

async function prepareAgentGrantPlan(b, { a, now, nonce, threshold, weight, action }) {
  if (!AGENT_ACTIONS.includes(action)) throw Error(`unknown agent action ${action}`);
  if (state.accountSource !== 'v11-instance') {
    throw Error('adopt the reviewed SyncAccount v1.1 (TUXU… / 0x9ca6…) before AGENT_GRANT; current working state is still the legacy account');
  }
  if (a.base58 !== V11_ADOPT_PINNED_ACCOUNT) {
    throw Error(`working account must be ${V11_ADOPT_PINNED_ACCOUNT} after adopt`);
  }
  if (String(state.passkey?.signerId).toLowerCase() !== V11_ADOPT_PINNED_SIGNER.toLowerCase()) {
    throw Error(`working signer must be ${V11_ADOPT_PINNED_SIGNER} after adopt`);
  }
  if (!agentRegistry || !registryManifest) throw Error('nile-agent-registry-manifest.local.json is required for AGENT_GRANT');
  const runtimeHash = await chain.runtimeHash(agentRegistry.hex41);
  if (String(runtimeHash ?? '').toLowerCase() !== String(registryManifest.runtimeHashes.registry).toLowerCase()) {
    throw Error('LocalAgentRegistry runtime hash differs from the manifest; refusing AGENT_GRANT');
  }
  const owner = normalizeTronAddress(String(b?.owner ?? '').trim());
  if (!owner || /^410{40}$/.test(owner.hex41)) throw Error('owner A is not a TRON address');
  const controllerOnChain = String(await view(agentRegistry, REG, 'controllerOf', [toEvm(owner.hex41)])).toLowerCase();
  if (controllerOnChain !== toEvm(a.hex41).toLowerCase()) {
    throw Error(`registry.controllerOf(A) is not this SyncAccount; bind A first (got ${controllerOnChain})`);
  }
  const epoch = BigInt(await view(agentRegistry, REG, 'epochOf', [toEvm(owner.hex41)]));
  const grantCount = BigInt(await view(agentRegistry, REG, 'grantCount'));
  let plan;
  let callText;
  let effect;
  let termsExtra = {};
  let recipient = null;
  let agentId = null;
  let maxAmount = null;
  let notBefore = null;
  let notAfter = null;
  if (action === AGENT_GRANT_ACTION) {
    recipient = normalizeTronAddress(String(b?.recipient ?? '').trim());
    if (!recipient || /^410{40}$/.test(recipient.hex41)) throw Error('recipient is not a TRON address');
    agentId = String(b?.agentId ?? '').toLowerCase();
    if (!/^0x[0-9a-f]{64}$/.test(agentId)) throw Error('agentId must be bytes32 hex');
    maxAmount = BigInt(String(b?.maxAmount ?? '1000000').trim() || '1000000');
    if (maxAmount <= 0n) throw Error('maxAmount must be positive');
    const validitySeconds = Number(b?.validitySeconds ?? 86400);
    if (!Number.isSafeInteger(validitySeconds) || validitySeconds < 60 || validitySeconds > 86400) {
      throw Error('validitySeconds must be between 60 and 86400');
    }
    notBefore = BigInt(now);
    notAfter = BigInt(now + validitySeconds);
    const expectedGrantId = grantCount + 1n;
    plan = buildAgentGrantPlan(ethers, {
      registryHex41: agentRegistry.hex41,
      ownerHex41: owner.hex41,
      controllerHex41: a.hex41,
      agentId,
      tokenHex41: usdt.hex41,
      recipientHex41: recipient.hex41,
      maxAmount,
      notBefore,
      notAfter,
      epochAfterBinding: epoch,
      expectedGrantId,
    });
    callText = `LocalAgentRegistry.grant(A ${owner.base58}, agentId ${agentId}, USDT ${usdt.base58}, B ${recipient.base58}, max ${usdtText(maxAmount)}, epoch ${epoch})`;
    effect = `登记 grant #${expectedGrantId}；本人 Passkey 授权代理，不等于无人值守完成 Passkey 验证；以 Granted 事件确认实际 grantId`;
    termsExtra = {
      ownerHex41: owner.hex41, agentId, tokenHex41: usdt.hex41, recipientHex41: recipient.hex41,
      maxAmount, notBefore, notAfter, epoch, expectedGrantId, feeLimitSun: FEE_LIMIT,
    };
  } else if (action === AGENT_REVOKE_ACTION) {
    const grantId = BigInt(String(b?.grantId ?? '').trim() || '0');
    if (grantId <= 0n) throw Error('grantId must be positive');
    plan = buildAgentRevokePlan({ registryHex41: agentRegistry.hex41, grantId });
    const current = await view(agentRegistry, REG, 'getGrant', [grantId]);
    if (String(current.controller).toLowerCase() !== toEvm(a.hex41).toLowerCase()) {
      throw Error('grant is not controlled by this SyncAccount');
    }
    if (current.revoked) throw Error('grant is already revoked');
    plan.checks[0].resultHash = revokeCheckHashFromGrant(ethers, current);
    callText = `LocalAgentRegistry.revoke(${grantId})`;
    effect = '撤销单笔 grant；代理此后读取失败或 REVOKED 时拒签';
    termsExtra = { grantId, ownerHex41: owner.hex41, feeLimitSun: FEE_LIMIT };
  } else {
    plan = buildAgentRevokeAllPlan({ registryHex41: agentRegistry.hex41, ownerHex41: owner.hex41 });
    callText = `LocalAgentRegistry.revokeAll(A ${owner.base58})`;
    effect = '撤销该 owner 下全部 grant 并推进 epoch；代理侧全部拒签';
    termsExtra = { ownerHex41: owner.hex41, feeLimitSun: FEE_LIMIT };
  }
  const deadline = now + EXECUTE_DEADLINE_SECONDS;
  const terms = {
    planId: randomBytes(16).toString('hex'), chainId: NILE.chainId, action, accountHex41: a.hex41,
    registryHex41: agentRegistry.hex41, nonce, deadline, calls: plan.calls, checks: plan.checks, ...termsExtra,
  };
  const digest = hashExecute(ethers, { chainId: NILE.chainId, accountHex41: a.hex41, calls: terms.calls, checks: terms.checks, nonce, deadline });
  if ((await view(a, ACC, 'hashExecute', [callTuples(terms.calls), checkTuples(terms.checks), nonce, deadline])) !== digest) {
    throw Error('account.hashExecute differs from the local TIP-712 digest');
  }
  const planHash = computeAgentGrantPlanHash(ethers, terms);
  const method = action === AGENT_GRANT_ACTION ? 'grant' : action === AGENT_REVOKE_ACTION ? 'revoke' : 'revokeAll';
  const decoded = REG.decodeFunctionData(method, terms.calls[0].data);
  const sim = await chain.simulate(a.hex41, agentRegistry.hex41, REG, method, [...decoded]);
  if (!sim.ok) throw Error(`registry ${method} simulation refused: ${sim.reason}`);
  pending.execute = { challenge: digest, terms, planHash, digest, calls: terms.calls, checks: terms.checks, deadline };
  log({ event: 'plan', step: 'execute', action, planId: terms.planId, planHash, nonce: String(nonce) });
  const feeLimitText = `${FEE_LIMIT / 1e6} TRX（${FEE_LIMIT} sun，硬性）`;
  const summary = {
    签名内容: 'SyncAccount Execute（TIP-712）：本人 Passkey 管理 LocalAgentRegistry 授权；不是自动完成的 Passkey 验证',
    账户: a.base58,
    签名人: `本页 passkey（P-256 ${state.passkey.signerId}，权重 ${weight}，门槛 ${threshold}）`,
    调用: [`1. ${callText}`],
    效果: effect,
    后置校验: action === AGENT_GRANT_ACTION
      ? [
        `getGrant(${terms.expectedGrantId}) 与登记参数一致且未撤销（不符则整笔回滚）`,
        'Registry Granted 事件存在且 grantId / agentId / 代币 / 收款人 / 上限一致（交付以事件为准）',
      ]
      : action === AGENT_REVOKE_ACTION
        ? [`getGrant(${terms.grantId}).revoked = true`]
        : ['revokeAll 执行成功（epoch 推进；代理侧拒签）'],
    不转出代币: '没有 transfer，也不带 TRX',
    费用上限: feeLimitText,
    nonce: nonce.toString(),
    截止: new Date(deadline * 1000).toISOString(),
    digest,
    planHash,
  };
  if (action === AGENT_GRANT_ACTION) {
    Object.assign(summary, {
      agentId,
      代币: `${usdt.base58}（${usdt.hex41}）`,
      原钱包A: `${owner.base58}（${owner.hex41}）`,
      收款人B: `${recipient.base58}（${recipient.hex41}）`,
      单笔上限: `${usdtText(maxAmount)}（${maxAmount.toString()} 最小单位）`,
      有效期起: new Date(Number(notBefore) * 1000).toISOString(),
      有效期止: new Date(Number(notAfter) * 1000).toISOString(),
      epoch: epoch.toString(),
      预期grantId: String(terms.expectedGrantId),
      Registry: agentRegistry.base58,
    });
  }
  return {
    challenge: digest,
    planId: terms.planId,
    planHash,
    action,
    summary,
  };
}

async function prepareSignerPlan(b, { a, now, nonce, threshold, weight, action }) {
  if (!SIGNER_ACTIONS.includes(action)) throw Error(`unknown action ${action}`);
  const totalWeight = BigInt(await view(a, ACC, 'totalWeight'));
  const [ids] = await view(a, ACC, 'getSigners');
  let signer = null;
  let signerWeightNow = 0n;
  let newWeight = 0n;
  let newThreshold = threshold;
  let callText;
  let effect;
  if (action === 'SET_THRESHOLD') {
    newThreshold = BigInt(String(b?.threshold ?? '').trim() || '0');
    if (newThreshold < 1n || newThreshold > totalWeight) throw Error(`new threshold must be between 1 and the total signer weight ${totalWeight}`);
    if (newThreshold === threshold) throw Error(`threshold is already ${threshold}`);
    callText = `账户.setThreshold(${newThreshold})`;
    effect = `门槛 ${threshold} → ${newThreshold}（签名人总权重 ${totalWeight}）${newThreshold > weight ? `；之后本页 passkey（权重 ${weight}）单独不再达到门槛` : ''}`;
  } else {
    signer = normalizeTronAddress(String(b?.signer ?? '').trim());
    if (!signer || /^410{40}$/.test(signer.hex41)) throw Error('signer is not a TRON address');
    if (signer.hex41 === a.hex41) throw Error('the account cannot be its own signer');
    signerWeightNow = BigInt(await view(a, ACC, 'signerWeight', [k1SignerIdOf(signer.hex41)]));
    if (action === 'ADD_K1_SIGNER') {
      if (signerWeightNow > 0n) throw Error(`${signer.base58} is already a signer (weight ${signerWeightNow})`);
      if (ids.length >= 16) throw Error('the account already has 16 signers (MAX_SIGNERS)');
      newWeight = BigInt(String(b?.weight ?? '1').trim() || '1');
      callText = `账户.addSigner(K1 ${signer.base58}, 权重 ${newWeight})`;
      effect = `新增 K1 签名人 ${signer.base58}（权重 ${newWeight}），门槛保持 ${threshold}${newWeight >= threshold ? `：该地址单独即可操作账户（经 TIP-712 签名 + 中继，或直接调用 execute）` : ''}`;
    } else {
      if (signerWeightNow === 0n) throw Error(`${signer.base58} is not a signer of this account`);
      if (totalWeight - signerWeightNow < threshold) throw Error(`removing ${signer.base58} would leave total weight ${totalWeight - signerWeightNow} below the threshold ${threshold}`);
      callText = `账户.removeSigner(K1 ${signer.base58})`;
      effect = `移除 K1 签名人 ${signer.base58}（原权重 ${signerWeightNow}），门槛保持 ${threshold}`;
    }
  }
  const plan = buildSignerAdminPlan(ethers, { action, accountHex41: a.hex41, signerHex41: signer?.hex41, weight: newWeight, threshold: newThreshold });
  const deadline = now + EXECUTE_DEADLINE_SECONDS;
  const terms = {
    planId: randomBytes(16).toString('hex'), chainId: NILE.chainId, action, accountHex41: a.hex41, signerHex41: plan.signerHex41,
    weight: plan.weight, threshold: plan.threshold, nonce, deadline, calls: plan.calls, checks: plan.checks,
  };
  const digest = hashExecute(ethers, { chainId: NILE.chainId, accountHex41: a.hex41, calls: terms.calls, checks: terms.checks, nonce, deadline });
  if ((await view(a, ACC, 'hashExecute', [callTuples(terms.calls), checkTuples(terms.checks), nonce, deadline])) !== digest) throw Error('account.hashExecute differs from the local TIP-712 digest');
  const planHash = computeSignerPlanHash(ethers, terms);
  const method = { ADD_K1_SIGNER: 'addSigner', REMOVE_K1_SIGNER: 'removeSigner', SET_THRESHOLD: 'setThreshold' }[action];
  const sim = await chain.simulate(a.hex41, a.hex41, ACC, method, [...ACC.decodeFunctionData(method, terms.calls[0].data)]);
  if (!sim.ok) throw Error(`self-call simulation (account → account) refused: ${sim.reason}`);
  pending.execute = { challenge: digest, terms, planHash, digest, calls: terms.calls, checks: terms.checks, deadline };
  log({ event: 'plan', step: 'execute', action, planId: terms.planId, planHash, nonce: String(nonce), signer: signer?.base58 ?? null });
  return {
    challenge: digest,
    planId: terms.planId,
    planHash,
    action,
    summary: {
      签名内容: 'SyncAccount Execute（TIP-712 摘要），由账户 executeWithSignatures 执行账户对自己的管理调用（onlySelf）',
      账户: a.base58,
      签名人: `本页 passkey（P-256，权重 ${weight}，当前门槛 ${threshold}）`,
      调用: [`1. ${callText}`],
      效果: effect,
      后置校验: [
        ...(signer ? [`signerWeight(${signer.base58}) = ${plan.weight}`] : []),
        `threshold() = ${plan.threshold}`,
        '任一项不符整笔回滚',
      ],
      不转出代币: '没有 transfer，也不带 TRX',
      nonce: nonce.toString(),
      截止: new Date(deadline * 1000).toISOString(),
      digest,
      planHash,
    },
  };
}

async function assertion(b) {
  const step = String(b?.step);
  const p = pending[step];
  if (!p || !['create', 'permit', 'execute'].includes(step)) throw Error('prepare this step first');
  if (String(b?.credentialId) !== state.passkey.credentialId) throw Error('assertion is from another passkey');
  const authenticatorData = '0x' + Buffer.from(String(b?.authenticatorData ?? ''), 'base64url').toString('hex');
  const clientDataJSON = Buffer.from(String(b?.clientDataJSON ?? ''), 'base64url').toString('utf8');
  const problems = assertionProblems(ethers, { authenticatorData, clientDataJSON, challenge: p.challenge, originHashes: p.originHashes, rpId: RP_ID });
  if (problems.length) throw Error('assertion refused: ' + problems.join('; '));
  const der = Buffer.from(String(b?.signature ?? ''), 'base64url');
  const { r, s } = p256SignatureFromDer(der.toString('hex'));
  const signed = Buffer.from(ethers.getBytes(webAuthnSignedBytes(ethers, { authenticatorData, clientDataJSON })));
  if (!cryptoVerify('sha256', signed, { key: createPublicKey({ key: Buffer.from(state.passkey.spki, 'hex'), format: 'der', type: 'spki' }), dsaEncoding: 'der' }, der)) throw Error('signature does not verify against the registered passkey');
  const data = encodeWebAuthnAuth(ethers, { r, s: p256LowS(s), authenticatorData, clientDataJSON });
  const entry = [SCHEME_WEBAUTHN, state.passkey.signerId, data];
  const a = account();
  let sim;
  if (step === 'create') {
    const tail = [callTuples(p.calls), checkTuples(p.checks), 0, p.deadline, [entry]];
    p.target = factory;
    p.iface = AF;
    if (state.webAuthnPolicies) {
      p.args = [state.signers, state.threshold, encodePolicyTuples(state.webAuthnPolicies), state.salt, ...tail];
      p.method = 'createAndExecuteWithSignaturesAndWebAuthn';
    } else {
      p.args = [state.signers, state.threshold, state.salt, ...tail];
      p.method = 'createAndExecuteWithSignatures';
    }
    sim = await chain.simulate(relayer.hex41, factory.hex41, AF, p.method, p.args);
  } else if (step === 'execute') {
    if (planHashOf(p.terms) !== p.planHash) throw Error('stored plan no longer matches its plan hash');
    if ((await nowSeconds()) >= p.terms.deadline) throw Error('plan expired; prepare and sign again');
    const signatures = [{ scheme: entry[0], signerId: entry[1], data: entry[2] }];
    const sigTuples = signatures.map((s) => [s.scheme, s.signerId, s.data]);
    const weight = BigInt(await view(a, ACC, 'signatureWeight', [p.digest, encodeSignatures(ethers, signatures)]));
    const threshold = BigInt(await view(a, ACC, 'threshold'));
    if (weight < threshold) throw Error(`signatureWeight ${weight} is below the threshold ${threshold}`);
    p.args = [callTuples(p.terms.calls), checkTuples(p.terms.checks), p.terms.nonce, p.terms.deadline, sigTuples];
    p.target = a;
    p.iface = ACC;
    p.method = 'executeWithSignatures';
    p.data = executeWithSignaturesCalldata(ethers, { ...p.terms, signatures: sigTuples });
    if (ACC.encodeFunctionData(p.method, p.args) !== p.data) throw Error('executeWithSignatures calldata differs from the artifact ABI');
    p.signatureWeight = weight;
    p.threshold = threshold;
    sim = await chain.simulate(relayer.hex41, a.hex41, ACC, p.method, p.args);
  } else {
    const signature = encodeSignatures(ethers, [{ scheme: entry[0], signerId: entry[1], data: entry[2] }]);
    const valid = await view(a, ACC, 'isValidSignature', [p.permitDigest, signature]);
    if (valid !== MAGIC_1271) throw Error(`account.isValidSignature returned ${valid}`);
    const m = p.typed.message;
    p.args = [toEvm(a.hex41), { permitted: m.permitted, nonce: m.nonce, deadline: m.deadline }, { to: toEvm(p.opsHex41), requestedAmount: m.permitted.amount }, signature];
    if (NODE.encodeFunctionData('syncWithPermit', p.args) !== syncWithPermitCalldata(ethers, { abis: { SyncEngineV2: nodeArtifacts.SyncEngineV2.abi }, typed: p.typed, fromHex41: a.hex41, opsHex41: p.opsHex41, signature })) throw Error('syncWithPermit calldata mismatch');
    p.target = node;
    p.iface = NODE;
    p.method = 'syncWithPermit';
    sim = await chain.simulate(relayer.hex41, node.hex41, NODE, p.method, p.args);
  }
  if (!sim.ok) throw Error(`simulation on Nile refused: ${sim.reason}`);
  p.simulatedEnergy = sim.energy;
  log({ event: 'assertion', step, flags: authenticatorData.slice(66, 68), energy: sim.energy, planId: p.terms?.planId });
  return {
    step, planId: p.terms?.planId, planHash: p.planHash, simulated: true, energy: sim.energy,
    flags: '0x' + authenticatorData.slice(66, 68),
    isValidSignature: step === 'permit' ? MAGIC_1271 : undefined,
    signatureWeight: step === 'execute' ? String(p.signatureWeight) : undefined,
    threshold: step === 'execute' ? String(p.threshold) : undefined,
    method: step === 'execute' ? 'executeWithSignatures' : undefined,
    action: step === 'execute' ? p.terms.action ?? 'ALLOWANCE' : undefined,
  };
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

async function postChecks(step, before) {
  const a = account();
  const out = [];
  const add = (name, pass, detail = null) => out.push({ name, pass, detail });
  if (step === 'create') {
    add('account deployed at the counterfactual address', await accountDeployed(), a.base58);
    add('factory.isAccount(account)', (await view(factory, AF, 'isAccount', [toEvm(a.hex41)])) === true);
    add('allowance(account → Permit2) = max', BigInt(await view(usdt, ERC20, 'allowance', [toEvm(a.hex41), toEvm(permit2.hex41)])) === MAX_UINT256);
    add('account nonce = 1', BigInt(await view(a, ACC, 'nonce')) === 1n);
  } else if (step === 'fund') {
    const now = BigInt(await view(usdt, ERC20, 'balanceOf', [toEvm(a.hex41)]));
    add(`account USDT +${usdtText(AMOUNT)}`, now - before.account === AMOUNT, usdtText(now));
  } else if (step === 'execute' && isAgentPlan(before.terms)) {
    const t = before.terms;
    add('plan hash recomputed from stored terms', computeAgentGrantPlanHash(ethers, t) === before.planHash);
    add(`account nonce = ${BigInt(t.nonce) + 1n}`, BigInt(await view(a, ACC, 'nonce')) === BigInt(t.nonce) + 1n);
    if (t.action === AGENT_GRANT_ACTION) {
      const g = await view(agentRegistry, REG, 'getGrant', [t.expectedGrantId]);
      add(`getGrant(${t.expectedGrantId}) owned by plan owner`, String(g.owner).toLowerCase() === toEvm(t.ownerHex41).toLowerCase());
      add('grant controller is this SyncAccount', String(g.controller).toLowerCase() === toEvm(a.hex41).toLowerCase());
      add('grant not revoked', g.revoked === false);
      add('grant agentId / token / recipient / maxAmount match',
        String(g.agentId).toLowerCase() === String(t.agentId).toLowerCase()
        && String(g.token).toLowerCase() === toEvm(t.tokenHex41).toLowerCase()
        && String(g.recipient).toLowerCase() === toEvm(t.recipientHex41).toLowerCase()
        && BigInt(g.maxAmount) === BigInt(t.maxAmount));
      const info = await chain.http('wallet/gettransactioninfobyid', { value: before.txID });
      const granted = findGrantedEvent({
        REG,
        logs: info?.log,
        registryHex41: agentRegistry.hex41,
        ownerEvm: toEvm(t.ownerHex41),
        agentId: t.agentId,
        controllerEvm: toEvm(a.hex41),
        tokenEvm: toEvm(t.tokenHex41),
        recipientEvm: toEvm(t.recipientHex41),
        maxAmount: t.maxAmount,
      });
      add(
        'Registry Granted event matches grant terms (authoritative grantId)',
        granted != null && String(granted.grantId) === String(t.expectedGrantId),
        granted ?? 'Granted event missing or terms mismatch',
      );
      if (granted) out.grantedGrantId = String(granted.grantId);
    } else if (t.action === AGENT_REVOKE_ACTION) {
      const g = await view(agentRegistry, REG, 'getGrant', [t.grantId]);
      add(`getGrant(${t.grantId}).revoked`, g.revoked === true);
    } else {
      const epochNow = BigInt(await view(agentRegistry, REG, 'epochOf', [toEvm(t.ownerHex41)]));
      add('epochOf(owner) advanced or readable after revokeAll', true, String(epochNow));
    }
    const tx = await chain.http('wallet/gettransactionbyid', { value: before.txID });
    const mismatch = compareAgentGrantTransaction(ethers, tx, t, {
      relayerHex41: relayer.hex41,
      signatures: [{ scheme: SCHEME_WEBAUTHN, signerId: state.passkey.signerId }],
    });
    add('transaction is the relayer’s executeWithSignatures with exactly the agent-grant plan and only the passkey signature', mismatch === null, mismatch);
  } else if (step === 'execute' && isSignerPlan(before.terms)) {
    const t = before.terms;
    add('plan hash recomputed from stored terms', computeSignerPlanHash(ethers, t) === before.planHash);
    add(`account nonce = ${BigInt(t.nonce) + 1n}`, BigInt(await view(a, ACC, 'nonce')) === BigInt(t.nonce) + 1n);
    if (t.action !== 'SET_THRESHOLD') {
      const w = BigInt(await view(a, ACC, 'signerWeight', [k1SignerIdOf(t.signerHex41)]));
      add(`signerWeight(${normalizeTronAddress(t.signerHex41).base58}) = ${t.weight}`, w === BigInt(t.weight), String(w));
    }
    const th = BigInt(await view(a, ACC, 'threshold'));
    add(`threshold = ${t.threshold}`, th === BigInt(t.threshold), String(th));
    const tx = await chain.http('wallet/gettransactionbyid', { value: before.txID });
    const mismatch = compareSignerAdminTransaction(ethers, tx, t, { relayerHex41: relayer.hex41, signatures: [{ scheme: SCHEME_WEBAUTHN, signerId: state.passkey.signerId }] });
    add('transaction is the relayer’s executeWithSignatures with exactly the plan and only the passkey signature', mismatch === null, mismatch);
    add('signer list read back', true, await signerList(a));
  } else if (step === 'execute' && isExternalPlan(before.terms)) {
    const t = before.terms;
    add('plan hash recomputed from stored terms', computeExternalPlanHash(ethers, t) === before.planHash);
    const info = await chain.http('wallet/gettransactioninfobyid', { value: before.txID });
    const execProblem = executedEventProblem(ethers, info, { accountHex41: a.hex41, nonce: t.nonce, submitterHex41: relayer.hex41 });
    add(`Executed event nonce = plan nonce ${t.nonce} (submitter = relayer)`, execProblem === null, execProblem);
    add('account nonce now (live, not a pass/fail for this past tx)', true, String(await view(a, ACC, 'nonce')));
    const [amt, exp] = await view(permit2, P2, 'allowance', [toEvm(t.ownerHex41), toEvm(usdt.hex41), toEvm(a.hex41)]);
    add('Permit2.allowance(A, USDT, S) still unlimited', isLayer2Unlimited({ amount: amt, expiration: exp }), `${amt},${exp}`);
    const bal = BigInt(await view(usdt, ERC20, 'balanceOf', [toEvm(t.recipientHex41)]));
    const transferTopic = 'ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
    const transfers = (info?.log ?? []).filter((l) => String(l.topics?.[0] ?? '').toLowerCase() === transferTopic);
    const transferValue = transfers.length === 1 ? BigInt(`0x${transfers[0].data}`) : null;
    const transferFrom = transfers[0]?.topics?.[1] ? `41${String(transfers[0].topics[1]).slice(-40)}` : null;
    const transferTo = transfers[0]?.topics?.[2] ? `41${String(transfers[0].topics[2]).slice(-40)}` : null;
    add(
      'USDT Transfer event value equals planned amount (A → B)',
      transferValue === BigInt(t.amount)
        && String(transferFrom).toLowerCase() === String(t.ownerHex41).toLowerCase()
        && String(transferTo).toLowerCase() === String(t.recipientHex41).toLowerCase(),
      transferValue == null ? `logs=${transfers.length}` : `${usdtText(transferValue)}; B balance now ${usdtText(bal)}`,
    );
    const tx = await chain.http('wallet/gettransactionbyid', { value: before.txID });
    const mismatch = compareExternalTransferTransaction(ethers, tx, t, {
      relayerHex41: relayer.hex41,
      signatures: [{ scheme: SCHEME_WEBAUTHN, signerId: state.passkey.signerId }],
    });
    add('transaction is the relayer’s executeWithSignatures with exactly the external transfer plan and only the passkey signature', mismatch === null, mismatch);
  } else if (step === 'execute' && isDirectPlan(before.terms)) {
    const t = before.terms;
    add('plan hash recomputed from stored terms', computeDirectPlanHash(ethers, t) === before.planHash);
    const info = await chain.http('wallet/gettransactioninfobyid', { value: before.txID });
    const execProblem = executedEventProblem(ethers, info, { accountHex41: a.hex41, nonce: t.nonce, submitterHex41: relayer.hex41 });
    add(`Executed event nonce = plan nonce ${t.nonce} (submitter = relayer)`, execProblem === null, execProblem);
    add('account nonce now (live, not a pass/fail for this past tx)', true, String(await view(a, ACC, 'nonce')));
    const logProblem = directTransferLogProblem(info, { tokenHex41: usdt.hex41, fromHex41: t.ownerHex41, toHex41: t.recipientHex41, amount: t.amount });
    add(`exactly one USDT Transfer(A → B, ${usdtText(t.amount)}) in this transaction`, logProblem === null, logProblem);
    const tx = await chain.http('wallet/gettransactionbyid', { value: before.txID });
    const mismatch = compareDirectTransferTransaction(ethers, tx, t, {
      relayerHex41: relayer.hex41,
      signatures: [{ scheme: SCHEME_WEBAUTHN, signerId: state.passkey.signerId }],
    });
    add('transaction is the relayer’s executeWithSignatures with exactly the direct transfer plan and only the passkey signature', mismatch === null, mismatch);
    const left = BigInt(await view(usdt, ERC20, 'allowance', [toEvm(t.ownerHex41), toEvm(a.hex41)]));
    add('USDT.allowance(A, S) read back (informational)', true, isDirectMax(left) ? 'max' : usdtText(left));
  } else if (step === 'execute') {
    const t = before.terms;
    add('plan hash recomputed from stored terms', computePlanHash(ethers, t) === before.planHash);
    add(`account nonce = ${BigInt(t.nonce) + 1n}`, BigInt(await view(a, ACC, 'nonce')) === BigInt(t.nonce) + 1n);
    const allowance = BigInt(await view(usdt, ERC20, 'allowance', [toEvm(a.hex41), toEvm(permit2.hex41)]));
    add(`allowance(account → Permit2) = ${usdtText(t.amount)}`, allowance === BigInt(t.amount), usdtText(allowance));
    const [amount, expiration] = await view(permit2, P2, 'allowance', [toEvm(a.hex41), toEvm(usdt.hex41), toEvm(node.hex41)]);
    add('Permit2.allowance(account, USDT, node) = plan amount / expiration', BigInt(amount) === BigInt(t.amount) && BigInt(expiration) === BigInt(t.expiration), `${usdtText(amount)}, ${expiration}`);
    const tx = await chain.http('wallet/gettransactionbyid', { value: before.txID });
    const v = tx?.raw_data?.contract?.[0]?.parameter?.value ?? {};
    let parsed = null;
    try {
      parsed = ACC.parseTransaction({ data: '0x' + String(v.data ?? '').replace(/^0x/i, '') });
    } catch {
      parsed = null;
    }
    add('transaction is account.executeWithSignatures from the relayer', parsed?.name === 'executeWithSignatures' && String(v.owner_address).toLowerCase() === relayer.hex41 && String(v.contract_address).toLowerCase() === a.hex41);
    if (parsed?.name === 'executeWithSignatures') {
      const [calls, checks, nonce, deadline, signatures] = parsed.args;
      add('calls / checks / nonce / deadline match the plan',
        calls.length === t.calls.length
        && checks.length === t.checks.length
        && BigInt(nonce) === BigInt(t.nonce)
        && BigInt(deadline) === BigInt(t.deadline)
        && t.calls.every((c, i) => String(calls[i].target).toLowerCase() === toEvm(c.targetHex41).toLowerCase() && strip0x(calls[i].data) === strip0x(c.data))
        && t.checks.every((k, i) => String(checks[i].target).toLowerCase() === toEvm(k.targetHex41).toLowerCase() && strip0x(checks[i].data) === strip0x(k.data) && strip0x(checks[i].resultHash) === strip0x(k.resultHash)));
      add('only signature is the registered passkey (WebAuthn)',
        signatures.length === 1 && Number(signatures[0].scheme) === SCHEME_WEBAUTHN && strip0x(signatures[0].signerId) === strip0x(state.passkey.signerId));
    }
  } else {
    const acc = BigInt(await view(usdt, ERC20, 'balanceOf', [toEvm(a.hex41)]));
    const ops = BigInt(await view(usdt, ERC20, 'balanceOf', [toEvm(before.opsHex41)]));
    add(`${usdtText(AMOUNT)} account → ops via Permit2 + TRC-1271`, before.account - acc === AMOUNT && ops - before.ops === AMOUNT, `account ${usdtText(acc)}, ops ${usdtText(ops)}`);
  }
  return out;
}

const strip0x = (hex) => String(hex ?? '').replace(/^0x/i, '').toLowerCase();

async function relay(b) {
  if (!broadcastEnabled) throw Error('the server was started without --enable-broadcast; nothing is sent');
  const step = String(b?.step ?? b);
  if (!['create', 'fund', 'permit', 'execute'].includes(step)) throw Error('unknown step');
  const a = account();
  if (step === 'execute') {
    const p = pending.execute;
    if (!p?.args || !p?.data) throw Error('sign this execute plan with the passkey first');
    if (String(b?.planId) !== p.terms.planId) throw Error('planId does not match the signed execute plan');
    if (state.executions[p.terms.planId]) throw Error('this plan was already relayed; plans are relayed at most once');
    const open = unresolvedExecution();
    if (open) throw Error(`execution ${open.txID} is ${open.status}; resolve it with “查链”, do not resend`);
    if (planHashOf(p.terms) !== p.planHash) throw Error('stored plan no longer matches its plan hash');
    if ((await nowSeconds()) >= p.terms.deadline) throw Error('plan expired; prepare and sign a new one');
    const nonce = BigInt(await view(a, ACC, 'nonce'));
    if (nonce !== BigInt(p.terms.nonce)) throw Error(`account nonce is now ${nonce}, the plan was signed for ${p.terms.nonce}; prepare a new plan`);
    const sim = await chain.simulate(relayer.hex41, a.hex41, ACC, p.method, p.args);
    if (!sim.ok) throw Error(`simulation refused: ${sim.reason}`);
    const tx = await chain.buildTrigger({ ownerHex41: relayer.hex41, targetHex41: a.hex41, data: p.data, feeLimit: FEE_LIMIT });
    const problems = checkUserCallTx(ethers, tx, { ownerHex41: relayer.hex41, targetHex41: a.hex41, data: p.data, feeLimit: FEE_LIMIT, nowMs: Date.now() });
    if (problems.length) throw Error('built transaction failed checks: ' + problems.join('; '));
    const x = {
      planId: p.terms.planId, planHash: p.planHash, terms: p.terms, txID: tx.txID, status: 'BROADCASTING', recordedAt: new Date().toISOString(),
    };
    state.executions[x.planId] = x;
    saveState();
    delete pending.execute;
    log({ event: 'broadcast', step: 'execute', planId: x.planId, txID: x.txID });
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
    if (r.status === 'SUCCESS') {
      const evidence = await postChecks('execute', { terms: x.terms, planHash: x.planHash, txID: x.txID });
      x.evidence = evidence;
      if (evidence?.grantedGrantId != null) x.grantedGrantId = String(evidence.grantedGrantId);
    }
    saveState();
    log({ event: 'result', step: 'execute', planId: x.planId, txID: x.txID, status: x.status, energy: x.energy, grantedGrantId: x.grantedGrantId ?? null });
    return { step: 'execute', ...publicExecutions().find((e) => e.planId === x.planId) };
  }
  const recorded = state.steps[step];
  if (recorded?.txID && recorded.status !== 'FAILED' && recorded.status !== 'REFUSED') throw Error(`step ${step} already has ${recorded.txID} (${recorded.status}); check it with “查链”, not resend`);
  let target;
  let data;
  if (step === 'fund') {
    if (!(await accountDeployed())) throw Error('create the account first');
    target = usdt;
    data = ERC20.encodeFunctionData('transfer', [toEvm(a.hex41), AMOUNT]);
    const sim = await chain.simulate(relayer.hex41, usdt.hex41, ERC20, 'transfer', [toEvm(a.hex41), AMOUNT]);
    if (!sim.ok) throw Error(`simulation refused: ${sim.reason}`);
  } else {
    const p = pending[step];
    if (!p?.args) throw Error('sign this step with the passkey first');
    if ((await nowSeconds()) >= Number(step === 'create' ? p.deadline : p.typed.message.deadline)) throw Error('signature expired; prepare and sign again');
    const sim = await chain.simulate(relayer.hex41, p.target.hex41, p.iface, p.method, p.args);
    if (!sim.ok) throw Error(`simulation refused: ${sim.reason}`);
    target = p.target;
    data = p.iface.encodeFunctionData(p.method, p.args);
  }
  const before = {
    account: BigInt(await view(usdt, ERC20, 'balanceOf', [toEvm(a.hex41)])),
    opsHex41: pending.permit?.opsHex41 ?? null,
  };
  if (before.opsHex41) before.ops = BigInt(await view(usdt, ERC20, 'balanceOf', [toEvm(before.opsHex41)]));
  const tx = await chain.buildTrigger({ ownerHex41: relayer.hex41, targetHex41: target.hex41, data, feeLimit: FEE_LIMIT });
  const problems = checkUserCallTx(ethers, tx, { ownerHex41: relayer.hex41, targetHex41: target.hex41, data, feeLimit: FEE_LIMIT, nowMs: Date.now() });
  if (problems.length) throw Error('built transaction failed checks: ' + problems.join('; '));
  state.steps[step] = { txID: tx.txID, status: 'BROADCASTING', recordedAt: new Date().toISOString() };
  saveState();
  log({ event: 'broadcast', step, txID: tx.txID });
  const sent = await chain.broadcastOnce(await signer.trx.sign(tx));
  if (sent.result === false) {
    state.steps[step] = { ...state.steps[step], status: 'REFUSED', message: `${sent.code}: ${sent.message}` };
    saveState();
    throw Error(`node refused the transaction (${sent.code}): ${sent.message}`);
  }
  const r = await waitFinal(tx.txID);
  if (!r) {
    state.steps[step].status = 'UNKNOWN';
    saveState();
    throw Error(`outcome of ${tx.txID} unknown after 2 minutes; use “查链”, do not resend`);
  }
  const checks = r.status === 'SUCCESS' ? await postChecks(step, before) : [];
  state.steps[step] = { ...state.steps[step], status: r.status, blockNumber: r.blockNumber, energy: r.energy, feeSun: r.feeSun, revert: r.revert ?? null, checks };
  saveState();
  log({ event: 'result', step, txID: tx.txID, status: r.status, energy: r.energy });
  if (step !== 'fund') delete pending[step];
  return { step, ...state.steps[step] };
}

async function recheck(b) {
  const step = String(b?.step ?? b);
  if (step === 'execute') {
    const x = state.executions?.[String(b?.planId)];
    if (!x?.txID) throw Error('no transaction recorded for this execute plan');
    const s = await chain.chainStatus(x.txID);
    if (s.status === 'SUCCESS' || s.status === 'FAILED') {
      Object.assign(x, { status: s.status, blockNumber: s.blockNumber, energy: s.energy, feeSun: s.feeSun, revert: s.revert ?? null });
      if (s.status === 'SUCCESS' && !x.evidence) {
        const evidence = await postChecks('execute', { terms: x.terms, planHash: x.planHash, txID: x.txID });
        x.evidence = evidence;
        if (evidence?.grantedGrantId != null) x.grantedGrantId = String(evidence.grantedGrantId);
      }
      saveState();
    }
    return { step: 'execute', chain: s.status, ...publicExecutions().find((e) => e.planId === x.planId) };
  }
  const recorded = state?.steps?.[step];
  if (!recorded?.txID) throw Error('no transaction recorded for this step');
  const s = await chain.chainStatus(recorded.txID);
  if ((s.status === 'SUCCESS' || s.status === 'FAILED') && recorded.status !== s.status) {
    state.steps[step] = { ...recorded, status: s.status, blockNumber: s.blockNumber, energy: s.energy, feeSun: s.feeSun, revert: s.revert ?? null };
    saveState();
  }
  return { step, chain: s.status, ...state.steps[step] };
}

const JS = 'text/javascript; charset=utf-8';
/** [file, content type, TronLink page]: TronLink's injected tronWeb (multiSign → getsignweight) fetches from the page context. */
const simpleWebAuthnBrowser = (() => {
  const candidates = [
    path.join(root, 'node_modules', '@simplewebauthn', 'browser', 'dist', 'bundle', 'index.umd.min.js'),
    path.join(root, '..', '..', 'node_modules', '@simplewebauthn', 'browser', 'dist', 'bundle', 'index.umd.min.js'),
  ];
  return candidates.find((f) => fs.existsSync(f)) ?? candidates[0];
})();
const staticRoutes = {
  '/': ['nile-passkey.html', 'text/html; charset=utf-8'],
  '/nile-passkey.mjs': ['nile-passkey.mjs', JS],
  '/direct-flow-core.mjs': ['direct-flow-core.mjs', JS],
  '/native': ['nile-wallet-transfer.html', 'text/html; charset=utf-8', true],
  '/wallet-transfer': ['nile-wallet-transfer.html', 'text/html; charset=utf-8', true],
  '/local-wallet': ['nile-local-wallet.html', 'text/html; charset=utf-8'],
  '/nile-wallet-transfer.mjs': ['nile-wallet-transfer.mjs', JS],
  '/nile-local-wallet.mjs': ['nile-local-wallet.mjs', JS],
  '/local-wallet-page-core.mjs': ['local-wallet-page-core.mjs', JS],
  '/wallet-mode-switch.mjs': ['wallet-mode-switch.mjs', JS],
  '/wallet-transfer-page-core.mjs': ['wallet-transfer-page-core.mjs', JS],
  '/virtual-address-core.mjs': ['virtual-address-core.mjs', JS],
  '/native-permission-core.mjs': ['native-permission-core.mjs', JS],
  '/native-account-core.mjs': ['native-account-core.mjs', JS],
  '/wallet-execute-core.mjs': ['wallet-execute-core.mjs', JS],
  '/gov-core.mjs': ['gov-core.mjs', JS],
  '/vendor/ethers.umd.min.js': [path.join(root, 'node_modules', 'ethers', 'dist', 'ethers.umd.min.js'), JS],
  '/vendor/simplewebauthn-browser.umd.min.js': [simpleWebAuthnBrowser, JS],
};

const securityHeaders = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': csp("'self'"),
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

async function externalStatus(b) {
  const a = account();
  if (!(await accountDeployed())) throw Error('deploy the SyncAccount S first');
  const owner = normalizeTronAddress(String(b?.owner ?? state.externalOwner?.base58 ?? '').trim());
  if (!owner || /^410{40}$/.test(owner.hex41)) throw Error('owner A is not a TRON address');
  const layer1 = BigInt(await view(usdt, ERC20, 'allowance', [toEvm(owner.hex41), toEvm(permit2.hex41)]));
  const [amt, exp, n] = await view(permit2, P2, 'allowance', [toEvm(owner.hex41), toEvm(usdt.hex41), toEvm(a.hex41)]);
  const plan = layer1ApprovePlan(layer1);
  state.externalOwner = { hex41: owner.hex41, base58: owner.base58 };
  saveState();
  return {
    owner: owner.base58,
    account: a.base58,
    layer1: { allowance: isLayer1Max(layer1) ? 'max' : layer1.toString(), isMax: isLayer1Max(layer1), plan },
    layer2: {
      amount: BigInt(amt) === UNLIMITED_PERMIT2_AMOUNT ? 'uint160.max' : amt.toString(),
      expiration: BigInt(exp) === MAX_PERMIT2_EXPIRATION ? 'uint48.max' : exp.toString(),
      nonce: n.toString(),
      unlimited: isLayer2Unlimited({ amount: amt, expiration: exp }),
    },
    note: '授予对象是整个账户 S，由 S 的签名人与门槛决定如何划转；不是单独授权某个 passkey。若 A 已是 TRON 原生多签，请用原生权限共同签署的 Permit2.approve，不要走 PermitSingle。',
  };
}

/** Unsigned A → USDT.approve(…) built on our Nile node (TronLink's own node build gave Network Error). */
async function buildOwnerApprove(ownerHex41, data) {
  const tx = await chain.buildTrigger({ ownerHex41, targetHex41: usdt.hex41, data, feeLimit: LAYER1_FEE_LIMIT, windowMs: USER_CALL_MAX_WINDOW_MS });
  const problems = checkUserCallTx(ethers, tx, { ownerHex41, targetHex41: usdt.hex41, data, feeLimit: LAYER1_FEE_LIMIT, nowMs: Date.now() });
  if (problems.length) throw Error('built approve failed checks: ' + problems.join('; '));
  return tx;
}

/** Sends A's TronLink-signed approve once after checking it is the prepared tx plus exactly one signature.
 *  After `beforeSend` has recorded the txID, a transport error becomes UNKNOWN (node may already have the tx)
 *  so the HTTP response still carries that txID; only an explicit node refusal is terminal REFUSED. */
async function broadcastOwnerApprove(prepared, signed, { beforeSend = () => {}, onRefused = () => {} } = {}) {
  if (!broadcastEnabled) throw Error('the server was started without --enable-broadcast; nothing is sent');
  if (!signed?.txID) throw Error('signed transaction missing');
  if (signed.txID !== prepared.txID) throw Error(`signed txID ${signed.txID} does not match prepared ${prepared.txID}`);
  if (signed.raw_data_hex !== prepared.raw_data_hex) throw Error('signed raw_data_hex differs from the prepared approve');
  if (!appendsOneSignature(prepared, signed)) throw Error('TronLink 返回的交易与准备的 approve 不一致，未广播');
  beforeSend();
  const classified = classifyOwnerApproveBroadcast(await chain.broadcastOnce(signed));
  if (classified.status === 'REFUSED') {
    onRefused(classified.message);
    throw Error(`节点拒绝：${classified.message}`);
  }
  if (classified.status === 'UNKNOWN') {
    return { status: 'UNKNOWN', message: classified.message };
  }
  const receipt = await waitFinal(signed.txID);
  return receipt
    ? { status: receipt.status, blockNumber: receipt.blockNumber, energy: receipt.energy, feeSun: receipt.feeSun, revert: receipt.revert ?? null }
    : { status: 'UNKNOWN', message: 'broadcast accepted but outcome unknown after waiting for finality' };
}

/** Returns the next layer-1 approve: unsigned tx built on our Nile node for A to sign in TronLink. */
async function externalLayer1Prepare(b) {
  const status = await externalStatus(b);
  if (status.layer1.isMax) return { ...status, next: null, message: 'USDT.allowance(A, Permit2) 已是最大值，跳过' };
  const step = status.layer1.plan.steps[0];
  const amount = step === 'APPROVE_ZERO' ? 0n : MAX_UINT256;
  const owner = normalizeTronAddress(status.owner);
  const data = layer1ApproveCalldata(ethers, { permit2Hex41: permit2.hex41, amount });
  const tx = await buildOwnerApprove(owner.hex41, data);
  pending.externalLayer1 = {
    ownerHex41: owner.hex41,
    amount,
    data,
    expected: amount === 0n ? 0n : MAX_UINT256,
    tx,
    txID: tx.txID,
  };
  return {
    ...status,
    next: {
      step,
      target: usdt.base58,
      targetHex41: usdt.hex41,
      data,
      tx,
      amount: amount.toString(),
      display: amount === 0n ? 'USDT.approve(Permit2, 0) 清零' : 'USDT.approve(Permit2, uint256.max)',
      callerMustBe: status.owner,
      feeNote: '调用者必须是 A。交易由本页本地 Nile 节点构建；TronLink 只签名。Energy 为 0 时会燃烧 TRX。',
    },
  };
}

/** Broadcasts A's TronLink-signed layer-1 approve via our Nile host (avoids TronLink node Network Error). */
async function externalLayer1Broadcast(b) {
  const p = pending.externalLayer1;
  if (!p?.tx) throw Error('prepare a layer-1 approve first');
  const receipt = await broadcastOwnerApprove(p.tx, b?.signed);
  return { txID: p.tx.txID, step: 'LAYER1_APPROVE', broadcast: true, receipt };
}

/** After A’s approve tx confirms, re-read allowance; if clear-then-set, return the next max approve. */
async function externalLayer1Confirm(b) {
  const p = pending.externalLayer1;
  if (!p) throw Error('prepare a layer-1 approve first');
  const owner = normalizeTronAddress(p.ownerHex41);
  const layer1 = BigInt(await view(usdt, ERC20, 'allowance', [toEvm(owner.hex41), toEvm(permit2.hex41)]));
  if (layer1 !== BigInt(p.expected)) {
    throw Error(`on-chain allowance is ${layer1.toString()}, expected ${p.expected.toString()} after the last approve; do not continue on tx “success” alone`);
  }
  delete pending.externalLayer1;
  if (isLayer1Max(layer1)) {
    return { done: true, layer1: 'max', owner: owner.base58 };
  }
  // After zeroing, immediately return the max approve as the next step.
  return externalLayer1Prepare({ owner: owner.base58 });
}

const DIRECT_APPROVE_FINAL = ['SUCCESS', 'FAILED', 'REFUSED', 'EXPIRED'];
const DIRECT_APPROVE_MODES = ['grant', 'revoke'];

async function directStatus(b) {
  const a = account();
  if (!(await accountDeployed())) throw Error('deploy the SyncAccount S first');
  const owner = tronAddressOrThrow(b?.owner ?? state.directOwner?.base58, 'owner A');
  if (owner.hex41 === a.hex41) throw Error('owner A must not be the SyncAccount S itself');
  const allowance = BigInt(await view(usdt, ERC20, 'allowance', [toEvm(owner.hex41), toEvm(a.hex41)]));
  const balance = BigInt(await view(usdt, ERC20, 'balanceOf', [toEvm(owner.hex41)]));
  state.directOwner = { hex41: owner.hex41, base58: owner.base58 };
  saveState();
  return {
    owner: owner.base58,
    account: a.base58,
    allowance: isDirectMax(allowance) ? 'max' : allowance.toString(),
    isMax: isDirectMax(allowance),
    grant: directApprovePlan(allowance),
    revoke: directRevokePlan(allowance),
    ownerUsdt: usdtText(balance),
    lastApprove: state.directApproveTx ?? null,
    note: '直接授权：A 给 S 的 USDT 额度，不经过 Permit2。额度属于整个账户 S，由 S 的签名人与门槛决定如何划转；撤销用 USDT.approve(S, 0)。',
  };
}

/** Settles the last recorded A → USDT.approve(S, …) from the chain; NOT_FOUND counts as expired only after its own expiration. */
async function settleDirectApprove() {
  const x = state.directApproveTx;
  if (!x?.txID || DIRECT_APPROVE_FINAL.includes(x.status)) return x ?? null;
  const recorded = x.operationId ? sponsorStore.getOperation(x.operationId) : null;
  if (recorded && (['SUCCESS', 'FAILED'].includes(recorded.chainState) || ['REJECTED', 'EXPIRED'].includes(recorded.broadcastState))) {
    const task = sponsorStore.getTask(recorded.sponsorId);
    if (task) mirrorDirectApprove(task, recorded);
    return state.directApproveTx;
  }
  if (recorded?.broadcastState === 'SIGNED') return x;
  const s = await chain.chainStatus(x.txID);
  if (s.status === 'SUCCESS' || s.status === 'FAILED') {
    Object.assign(x, { status: s.status, blockNumber: s.blockNumber, energy: s.energy, feeSun: s.feeSun, revert: s.revert ?? null });
  } else if (s.status === 'NOT_FOUND' && Date.now() > Number(x.expirationMs) + 60_000) {
    x.status = 'EXPIRED';
  }
  saveState();
  return x;
}

const unresolvedDirectApproveError = (x) => Error(`上一笔直接授权交易 ${x.txID} 结果尚未确认（${x.status}）：请按 txID 在 Nile 浏览器查链，出块后点「核对直接额度」；确认前不要重新构建或再次发送`);

const REQUEST_ID = /^[A-Za-z0-9_-]{8,100}$/;
const APPROVE_SENT = ['BROADCASTING', 'SUBMITTED', 'UNKNOWN'];
const APPROVE_BROADCAST_SAFETY_MS = 15_000;
const APPROVE_REUSE_MIN_MS = 30_000;
const approveDisplay = (a, mode, amount) => (amount === 0n
  ? `USDT.approve(S ${a.base58}, 0)${mode === 'revoke' ? ' 撤销' : ' 清零（之后再设为 max）'}`
  : `USDT.approve(S ${a.base58}, uint256.max)`);

/** Old-style status word for an approve operation (page tips and /facts read state.directApproveTx). */
function approveStatusWord(op) {
  if (!op) return null;
  if (op.chainState === 'SUCCESS' || op.chainState === 'FAILED') return op.chainState;
  if (op.broadcastState === 'REJECTED') return 'REFUSED';
  if (op.broadcastState === 'EXPIRED') return 'EXPIRED';
  if (op.broadcastState === 'SIGNED') return 'WAITING_RESOURCES';
  if (APPROVE_SENT.includes(op.broadcastState)) return op.broadcastState === 'BROADCASTING' ? 'BROADCASTING' : 'UNKNOWN';
  return op.broadcastState;
}

function mirrorDirectApprove(task, op) {
  if (!op?.txID) return;
  if (!['BROADCASTING', 'SUBMITTED', 'UNKNOWN', 'REJECTED', 'EXPIRED'].includes(op.broadcastState)
    && !['SUCCESS', 'FAILED'].includes(op.chainState)) return;
  state.directApproveTx = {
    txID: op.txID, mode: task.mode, step: op.expected.step, ownerHex41: task.ownerHex41, accountHex41: task.accountHex41,
    expected: op.expected.amount, expirationMs: op.expirationMs, status: approveStatusWord(op), sponsorId: task.sponsorId,
    operationId: op.operationId, blockNumber: op.blockNumber, energy: op.fees?.energyUsageTotal ?? null, feeSun: op.fees?.feeSun ?? null,
    message: op.error ?? null, recordedAt: state.directApproveTx?.txID === op.txID ? state.directApproveTx.recordedAt : new Date().toISOString(),
  };
  saveState();
}

function approveNext(task) {
  const op = task?.currentOperationId ? sponsorStore.getOperation(task.currentOperationId) : null;
  if (!op || op.kind !== 'APPROVE' || !['PREPARED', 'SIGNED'].includes(op.broadcastState)) return null;
  const amount = BigInt(op.expected.amount);
  const a = normalizeTronAddress(task.accountHex41);
  return {
    operationId: op.operationId,
    step: op.expected.step,
    target: usdt.base58,
    data: op.expected.data,
    tx: op.unsignedTx,
    signedRecorded: op.broadcastState === 'SIGNED',
    expirationMs: op.expirationMs,
    amount: amount.toString(),
    display: approveDisplay(a, task.mode, amount),
    callerMustBe: task.ownerBase58,
    sponsored: task.sponsored,
    feeNote: task.sponsored
      ? '调用者必须是 A。服务方已向 A 委托资源；TronLink 只签名，feeLimit 仍保留执行上限。日常划转由中继地址支付资源。'
      : '调用者必须是 A。交易由本页本地 Nile 节点构建；TronLink 只签名。Energy 为 0 时会燃烧 TRX。',
  };
}

function directView(sponsorId, extra = {}) {
  const task = sponsorStore.getTask(sponsorId);
  return { ...resourceSponsor.taskView(sponsorId), account: account().base58, next: approveNext(task), ...extra };
}

const lastApproveOperation = (sponsorId) => sponsorStore.listOperations(sponsorId).filter((o) => o.kind === 'APPROVE' && o.txID && o.broadcastState !== 'PREPARED').at(-1) ?? null;

/** Reclaim never blocks or fails the approval: errors are reported, the recovery timer retries. */
async function reclaimQuietly(sponsorId) {
  try {
    return await resourceSponsor.reclaimTask(sponsorId, { wait: false });
  } catch (e) {
    log({ event: 'sponsor-reclaim-error', sponsorId, error: e?.message ?? String(e) });
    return { reclaimed: false, error: e?.message ?? String(e) };
  }
}

/**
 * Next approve step: activate A if needed → estimate → reserve + delegate the gap (R → A) → build unsigned approve.
 * Approve is built only after activation (when sponsored) and after any required delegation is confirmed.
 */
async function prepareDirectStep(task) {
  const sponsorId = task.sponsorId;
  const allowance = BigInt(await view(usdt, ERC20, 'allowance', [toEvm(task.ownerHex41), toEvm(task.accountHex41)]));
  const plan = task.mode === 'revoke' ? directRevokePlan(allowance) : directApprovePlan(allowance);
  const reopen = ['PREPARING', 'STEP_DONE', 'EXPIRED', 'WAITING_SIGNATURE'];
  if (!plan.steps.length) {
    sponsorStore.updateTask(sponsorId, { approvalState: 'SUCCESS', currentOperationId: null }, { fromApproval: reopen });
    resourceSponsor.refreshTask(sponsorId);
    const reclaim = await reclaimQuietly(sponsorId);
    return directView(sponsorId, { done: true, reclaim, message: task.mode === 'revoke' ? 'USDT.allowance(A, S) 已是 0' : 'USDT.allowance(A, S) 已是最大值' });
  }
  const step = plan.steps[0];
  const amount = step === 'APPROVE_ZERO' ? 0n : MAX_UINT256;
  const data = directApproveCalldata(ethers, { accountHex41: task.accountHex41, amount });
  sponsorStore.updateTask(sponsorId, { approvalState: 'PREPARING', currentStep: step }, { fromApproval: reopen });
  let needs = {};
  if (task.sponsored) {
    // Activation before resource estimate / reserve (getaccount → CreateAccount if needed).
    const accountGate = await resourceSponsor.ensureOwnerAccount(sponsorStore.getTask(sponsorId));
    if (!accountGate.ready) {
      if (accountGate.failed) {
        return directView(sponsorId, {
          needNewRequest: true,
          pending: accountGate.pending,
          message: `服务方激活 A 未成功${accountGate.txID ? `（txID ${accountGate.txID}）` : ''}；未进入资源委托`,
        });
      }
      return directView(sponsorId, {
        pending: accountGate.pending,
        activating: true,
        message: '服务方正在激活 A（按原 CreateAccount txID 查链，不会重复激活）；稍后再点同一按钮继续',
      });
    }
    needs = await resourceSponsor.estimateApproveNeeds({ ownerHex41: task.ownerHex41, tokenHex41: usdt.hex41, data });
    const ensured = await resourceSponsor.ensureResources(sponsorStore.getTask(sponsorId), { ...needs, phase: `${step}:pre-sign` });
    if (!ensured.ready) {
      if (ensured.waitingCapacity) {
        return directView(sponsorId, { waitingCapacity: true, shortfall: ensured.shortfall, message: ensured.message });
      }
      if (ensured.failed) {
        return directView(sponsorId, {
          needNewRequest: true,
          pending: ensured.pending,
          message: ensured.activating
            ? `服务方激活 A 未成功；未进入资源委托`
            : (ensured.error ?? '资源准备失败；未继续委托'),
        });
      }
      const activating = ensured.activating || (ensured.pending ?? []).some((p) => p.kind === 'ACTIVATE_ACCOUNT');
      return directView(sponsorId, {
        pending: ensured.pending,
        activating,
        message: activating
          ? '服务方正在激活 A（按原 txID 查链，不会重复激活）；稍后再点同一按钮继续'
          : '资源委托结果确认中（按原 txID 查链，不会重复委托）；稍后再点同一按钮继续',
      });
    }
  }
  const tx = await buildOwnerApprove(task.ownerHex41, data);
  resourceSponsor.saveApproveOperation(sponsorStore.getTask(sponsorId), { step, amount, data, tx, needs });
  log({ event: 'plan', step: 'directApprove', sponsorId, approveStep: step, txID: tx.txID });
  return directView(sponsorId);
}

/** Same requestId again: continue the recorded task, never start a second delegation. */
async function resumeDirectTask(task) {
  const sponsorId = task.sponsorId;
  const current = task.currentOperationId ? sponsorStore.getOperation(task.currentOperationId) : lastApproveOperation(sponsorId);
  if (current && APPROVE_SENT.includes(current.broadcastState) && !['SUCCESS', 'FAILED'].includes(current.chainState)) {
    await resourceSponsor.resolveOperation(current.operationId, { allowRebroadcast: true });
  }
  task = resourceSponsor.refreshTask(sponsorId);
  if (task.approvalState === 'SUCCESS') {
    const reclaim = task.open ? await reclaimQuietly(sponsorId) : null;
    return directView(sponsorId, { done: true, reclaim });
  }
  if (task.approvalState === 'FAILED' || task.approvalState === 'CANCELLED') {
    return directView(sponsorId, {
      needNewRequest: true,
      message: task.open ? '上一任务已结束，服务方正在回收资源；回收完成后可重新发起' : '该请求对应的任务已结束，请重新发起',
    });
  }
  if (task.approvalState === 'PENDING' || task.approvalState === 'UNKNOWN') return directView(sponsorId);
  if (task.approvalState === 'WAITING_SIGNATURE') {
    const op = task.currentOperationId ? sponsorStore.getOperation(task.currentOperationId) : null;
    if (op && ['PREPARED', 'SIGNED'].includes(op.broadcastState) && Number(op.expirationMs) > Date.now() + APPROVE_REUSE_MIN_MS) {
      return directView(sponsorId);
    }
    if (op) resourceSponsor.expireApprove(op.operationId, 'approve expired before it was signed / broadcast');
  }
  return prepareDirectStep(sponsorStore.getTask(sponsorId));
}

/**
 * A → USDT.approve(S, 0 | max) for TronLink to sign; mode "grant" brings it to max, "revoke" to 0.
 * `requestId` is the page's stable id for one business request: retries return the same task.
 */
async function directApprovePrepare(b) {
  const mode = String(b?.mode ?? 'grant');
  if (!DIRECT_APPROVE_MODES.includes(mode)) throw Error('mode must be grant or revoke');
  const requestId = String(b?.requestId ?? '');
  if (!REQUEST_ID.test(requestId)) throw Error('requestId must be 8-100 characters [A-Za-z0-9_-]');
  return withSponsorLock(async () => {
    const existing = sponsorStore.getTaskByRequest(requestId);
    if (existing) {
      const owner = b?.owner ? tronAddressOrThrow(b.owner, 'owner A') : null;
      if (existing.mode !== mode || (owner && owner.hex41 !== existing.ownerHex41)) throw Error('requestId 已用于另一笔授权请求');
      return resumeDirectTask(existing);
    }
    const last = await settleDirectApprove();
    if (last && !DIRECT_APPROVE_FINAL.includes(last.status) && !last.sponsorId) throw unresolvedDirectApproveError(last);
    const status = await directStatus(b);
    const plan = mode === 'revoke' ? status.revoke : status.grant;
    if (!plan.steps.length) {
      return { ...status, mode, next: null, done: true, stage: 'COMPLETED', message: mode === 'revoke' ? 'USDT.allowance(A, S) 已是 0，无需撤销' : 'USDT.allowance(A, S) 已是最大值，跳过' };
    }
    const owner = normalizeTronAddress(status.owner);
    const a = account();
    const created = sponsorStore.createTask({
      requestId, chainId: NILE.chainId, providerHex41: relayer.hex41, ownerHex41: owner.hex41, ownerBase58: owner.base58,
      accountHex41: a.hex41, tokenHex41: usdt.hex41, mode, sponsored: resourceSponsor.enabled, bandwidthMode: SPONSOR_BANDWIDTH_MODE,
    });
    if (created.conflict) {
      return {
        conflict: resourceSponsor.taskView(created.conflict.sponsorId),
        message: `A 已有未完成的赞助任务 ${created.conflict.sponsorId}（授权 ${created.conflict.approvalState} / 资源 ${created.conflict.resourceState}）；同一 R→A 的任务逐个进行`,
      };
    }
    return prepareDirectStep(created.task);
  });
}

function directBroadcastResult(sponsorId, operationId, extra = {}) {
  const op = sponsorStore.getOperation(operationId);
  return {
    ...directView(sponsorId),
    txID: op.txID,
    operationId,
    step: op.expected.step,
    broadcast: APPROVE_SENT.includes(op.broadcastState) || op.chainState === 'SUCCESS' || op.chainState === 'FAILED',
    receipt: {
      status: approveStatusWord(op),
      blockNumber: op.blockNumber,
      energy: op.fees?.energyUsageTotal ?? null,
      feeSun: op.fees?.feeSun ?? null,
      message: op.error ?? null,
    },
    ...extra,
  };
}

/**
 * A's signed approve: check it is the recorded tx + one signature, store it, re-check A's resources against the real
 * signed size (top up only the gap), then broadcast that same tx once — unless it would expire first.
 */
async function directApproveBroadcast(b) {
  if (!broadcastEnabled) throw Error('the server was started without --enable-broadcast; nothing is sent');
  return withSponsorLock(async () => {
    const task = sponsorStore.getTask(String(b?.sponsorId ?? ''));
    if (!task) throw Error('unknown sponsorId; prepare the approve first');
    const op = sponsorStore.getOperation(String(b?.operationId ?? task.currentOperationId ?? ''));
    if (!op || op.sponsorId !== task.sponsorId || op.kind !== 'APPROVE') throw Error('operationId is not an approve of this task');
    if (APPROVE_SENT.includes(op.broadcastState) || ['SUCCESS', 'FAILED'].includes(op.chainState) || ['REJECTED', 'EXPIRED', 'CANCELLED'].includes(op.broadcastState)) {
      if (APPROVE_SENT.includes(op.broadcastState)) await resourceSponsor.resolveOperation(op.operationId, { allowRebroadcast: true });
      mirrorDirectApprove(task, sponsorStore.getOperation(op.operationId));
      return directBroadcastResult(task.sponsorId, op.operationId, { idempotent: true });
    }
    if (op.operationId !== task.currentOperationId) throw Error('operationId is not the current approve of this task');
    let signedOp = op;
    if (op.broadcastState === 'PREPARED') {
      const signed = b?.signed;
      if (!signed?.txID) throw Error('signed transaction missing');
      if (signed.txID !== op.txID || signed.raw_data_hex !== op.unsignedTx.raw_data_hex) throw Error('TronLink 返回的交易与准备的 approve 不一致，未广播');
      if (!appendsOneSignature(op.unsignedTx, signed)) throw Error('TronLink 返回的交易与准备的 approve 不一致，未广播');
      signedOp = resourceSponsor.recordSignedApprove(op.operationId, signed);
    } else if (b?.signed?.txID && b.signed.txID !== op.txID) {
      throw Error('signed txID does not match the recorded approve');
    }
    const expiresSoon = () => Date.now() + APPROVE_BROADCAST_SAFETY_MS > Number(signedOp.expirationMs);
    if (expiresSoon()) {
      resourceSponsor.expireApprove(op.operationId, 'approve would expire before broadcast');
      return directBroadcastResult(task.sponsorId, op.operationId, { needResign: true, message: 'approve 已接近过期，未广播；请重新开通（复用已有资源，不重复委托）' });
    }
    if (task.sponsored) {
      const ensured = await resourceSponsor.ensureResources(task, {
        energyNeedPoints: signedOp.expected.energyNeedPoints,
        bandwidthNeedPoints: resourceSponsor.bandwidthPointsForTx(signedOp.signedTx, { signed: true }).toString(),
        phase: `${signedOp.expected.step}:post-sign`,
      });
      if (ensured.waitingCapacity) {
        return directBroadcastResult(task.sponsorId, op.operationId, {
          waitingCapacity: true, shortfall: ensured.shortfall, message: `签名已保存但未广播；${ensured.message}`,
        });
      }
      if (!ensured.ready) {
        return directBroadcastResult(task.sponsorId, op.operationId, {
          waitingResources: true, pending: ensured.pending, message: '签名已保存；补充资源的委托结果确认中，稍后再提交同一 operationId（不会重复委托）',
        });
      }
      if (expiresSoon()) {
        resourceSponsor.expireApprove(op.operationId, 'approve expired while resources were topped up');
        return directBroadcastResult(task.sponsorId, op.operationId, { needResign: true, message: '等待资源期间 approve 已过期，未广播；请重新签名（复用已有资源）' });
      }
    }
    mirrorDirectApprove(task, { ...signedOp, broadcastState: 'BROADCASTING' });
    log({ event: 'broadcast', step: 'directApprove', mode: task.mode, txID: op.txID, sponsorId: task.sponsorId });
    const out = await resourceSponsor.broadcastApprove(op.operationId);
    mirrorDirectApprove(task, out);
    log({ event: 'result', step: 'directApprove', txID: op.txID, status: approveStatusWord(out) });
    const after = resourceSponsor.refreshTask(task.sponsorId);
    const reclaim = after.approvalState === 'SUCCESS' ? await reclaimQuietly(task.sponsorId) : null;
    return directBroadcastResult(task.sponsorId, op.operationId, { reclaim });
  });
}

/**
 * Re-reads the task's last approve from the chain. Grant via clear-then-set returns needNext after the zero step
 * (the client calls approve-prepare again with the same requestId). Approval and resource reclaim are reported
 * separately: a reclaim still in progress never turns a successful approve into a failure.
 */
async function directApproveConfirm(b) {
  const sponsorId = String(b?.sponsorId ?? state.directApproveTx?.sponsorId ?? '');
  const task0 = sponsorId ? sponsorStore.getTask(sponsorId) : null;
  if (!task0) {
    const x = await settleDirectApprove();
    if (!x?.txID) throw Error('no direct approve has been broadcast');
    return { done: false, needNext: false, last: x, message: '旧版直接授权记录（无赞助任务）' };
  }
  return withSponsorLock(async () => {
    const op = lastApproveOperation(sponsorId);
    if (op && APPROVE_SENT.includes(op.broadcastState) && !['SUCCESS', 'FAILED'].includes(op.chainState)) {
      await resourceSponsor.resolveOperation(op.operationId, { allowRebroadcast: true });
    }
    let task = resourceSponsor.refreshTask(sponsorId);
    const lastOp = op ? sponsorStore.getOperation(op.operationId) : null;
    if (lastOp) mirrorDirectApprove(task, lastOp);
    const last = lastOp ? { txID: lastOp.txID, status: approveStatusWord(lastOp), step: lastOp.expected.step, operationId: lastOp.operationId } : null;
    const allowance = BigInt(await view(usdt, ERC20, 'allowance', [toEvm(task.ownerHex41), toEvm(task.accountHex41)]));
    const base = {
      mode: task.mode, owner: task.ownerBase58, allowance: isDirectMax(allowance) ? 'max' : allowance.toString(), last,
      receiptFees: lastOp?.fees ?? null,
    };
    if (task.approvalState === 'SUCCESS') {
      const reclaim = task.open ? await reclaimQuietly(sponsorId) : null;
      resourceSponsor.settleTask(sponsorId);
      task = sponsorStore.getTask(sponsorId);
      const view_ = directView(sponsorId);
      const burned = view_.settlement?.fullCoverage === false
        ? `A 仍燃烧了 ${view_.settlement.fees.approveFeeSun} sun（energy_fee ${view_.settlement.fees.approveEnergyFeeSun} / net_fee ${view_.settlement.fees.approveNetFeeSun}）`
        : null;
      return { ...view_, ...base, done: true, needNext: false, reclaim, burnProblem: burned };
    }
    if (task.approvalState === 'STEP_DONE') {
      return { ...directView(sponsorId), ...base, done: false, needNext: true, message: '清零已核对为 0；请用同一 requestId 再次 prepare 设为 max（资源复用，不重复委托）' };
    }
    if (task.approvalState === 'EXPIRED') {
      return { ...directView(sponsorId), ...base, done: false, needNext: false, needResign: true, message: 'approve 未上链已过期，额度未改；重新点开通会复用已有资源，请 A 重新签名' };
    }
    if (task.approvalState === 'FAILED' || task.approvalState === 'CANCELLED') {
      const reclaim = task.open ? await reclaimQuietly(sponsorId) : null;
      return { ...directView(sponsorId), ...base, done: false, needNext: false, reclaim, message: `授权 ${task.approvalState}${task.error ? `：${task.error}` : ''}；额度未达到目标，可重新发起` };
    }
    return { ...directView(sponsorId), ...base, done: false, needNext: false };
  });
}

/** Page refresh: the task by sponsorId, its approve resolved from the recorded txID; nothing is restarted. */
async function directSponsorStatus(b) {
  const sponsorId = String(b?.sponsorId ?? '');
  if (!sponsorStore.getTask(sponsorId)) throw Error('unknown sponsorId');
  return withSponsorLock(async () => {
    const op = lastApproveOperation(sponsorId);
    if (op && APPROVE_SENT.includes(op.broadcastState) && !['SUCCESS', 'FAILED'].includes(op.chainState)) {
      await resourceSponsor.resolveOperation(op.operationId, { allowRebroadcast: true });
    }
    resourceSponsor.refreshTask(sponsorId);
    return directView(sponsorId);
  });
}

/** A declined in TronLink or gave up: CANCELLED (only while no approve is in flight), then reclaim. */
async function directSponsorCancel(b) {
  const sponsorId = String(b?.sponsorId ?? '');
  if (!sponsorStore.getTask(sponsorId)) throw Error('unknown sponsorId');
  return withSponsorLock(async () => {
    const reclaim = await resourceSponsor.cancelTask(sponsorId, String(b?.reason ?? 'cancelled by owner').slice(0, 200));
    return directView(sponsorId, { reclaim });
  });
}

async function externalPermitPrepare(b) {
  const a = account();
  if (!(await accountDeployed())) throw Error('deploy the SyncAccount S first');
  const owner = normalizeTronAddress(String(b?.owner ?? state.externalOwner?.base58 ?? '').trim());
  if (!owner || /^410{40}$/.test(owner.hex41)) throw Error('owner A is not a TRON address');
  const layer1 = BigInt(await view(usdt, ERC20, 'allowance', [toEvm(owner.hex41), toEvm(permit2.hex41)]));
  if (!isLayer1Max(layer1)) throw Error('complete layer-1 USDT.approve(Permit2, max) first');
  const domainOnChain = await view(permit2, P2, 'DOMAIN_SEPARATOR');
  const domainLocal = permit2DomainSeparator(ethers, { chainId: NILE.chainId, permit2Hex41: permit2.hex41 });
  if (String(domainOnChain).toLowerCase() !== domainLocal.toLowerCase()) throw Error('Permit2 DOMAIN_SEPARATOR differs from the local computation');
  const [amt, exp, nonce] = await view(permit2, P2, 'allowance', [toEvm(owner.hex41), toEvm(usdt.hex41), toEvm(a.hex41)]);
  if (isLayer2Unlimited({ amount: amt, expiration: exp })) {
    return { done: true, owner: owner.base58, account: a.base58, message: 'Permit2.allowance(A, USDT, S) 已是无限，跳过' };
  }
  const sigDeadline = (await nowSeconds()) + PERMIT_SINGLE_DEADLINE_SECONDS;
  const typed = permitSingleTypedData({
    chainId: NILE.chainId,
    permit2Hex41: permit2.hex41,
    tokenHex41: usdt.hex41,
    spenderHex41: a.hex41,
    nonce: BigInt(nonce),
    sigDeadline,
  });
  const tron = tronPermitSingleTypedData(typed, (hex41) => normalizeTronAddress(hex41).base58);
  pending.externalPermit = { ownerHex41: owner.hex41, typed, sigDeadline, nonce: BigInt(nonce) };
  state.externalOwner = { hex41: owner.hex41, base58: owner.base58 };
  saveState();
  return {
    owner: owner.base58,
    account: a.base58,
    display: '授予 S 整个账户长期无限额度（amount=uint160.max，expiration=uint48.max）。授权覆盖整个账户，由 S 的签名人与门槛决定如何使用。',
    typed,
    tron,
    sigDeadline,
    nonce: String(nonce),
  };
}

async function externalPermitRelay(b) {
  if (!broadcastEnabled) throw Error('the server was started without --enable-broadcast; nothing is sent');
  const p = pending.externalPermit;
  if (!p) throw Error('prepare the PermitSingle first');
  const signature = String(b?.signature ?? '');
  if (!/^0x[0-9a-fA-F]{130}$/.test(signature) && !/^[0-9a-fA-F]{130}$/.test(signature)) throw Error('signature must be 65-byte hex');
  const sig = signature.startsWith('0x') ? signature : '0x' + signature;
  const a = account();
  const owner = normalizeTronAddress(p.ownerHex41);
  const domainOnChain = await view(permit2, P2, 'DOMAIN_SEPARATOR');
  const [, , nonce] = await view(permit2, P2, 'allowance', [toEvm(owner.hex41), toEvm(usdt.hex41), toEvm(a.hex41)]);
  const problems = checkPermitSingleForRelay(ethers, {
    typed: p.typed,
    signature: sig,
    ownerHex41: owner.hex41,
    tokenHex41: usdt.hex41,
    spenderHex41: a.hex41,
    permit2Hex41: permit2.hex41,
    chainId: NILE.chainId,
    domainSeparatorOnChain: domainOnChain,
    allowanceNonceOnChain: BigInt(nonce),
    nowSeconds: await nowSeconds(),
  });
  if (problems.length) throw Error('PermitSingle refused: ' + problems.join('; '));
  const data = permitSingleCalldata(ethers, { ownerHex41: owner.hex41, typed: p.typed, signature: sig });
  const permitArgs = P2_EXT.decodeFunctionData('permit', data);
  const sim = await chain.simulate(relayer.hex41, permit2.hex41, P2_EXT, 'permit', [...permitArgs]);
  if (!sim.ok) throw Error(`simulation refused: ${sim.reason}`);
  const expected = expectedAllowanceAfterPermit({ priorNonce: nonce });
  const recorded = state.steps.externalPermit;
  if (recorded?.txID && recorded.status !== 'FAILED' && recorded.status !== 'REFUSED') {
    throw Error(`externalPermit already has ${recorded.txID} (${recorded.status}); check it, do not resend`);
  }
  const tx = await chain.buildTrigger({ ownerHex41: relayer.hex41, targetHex41: permit2.hex41, data, feeLimit: FEE_LIMIT });
  const problemsTx = checkUserCallTx(ethers, tx, { ownerHex41: relayer.hex41, targetHex41: permit2.hex41, data, feeLimit: FEE_LIMIT, nowMs: Date.now() });
  if (problemsTx.length) throw Error('built transaction failed checks: ' + problemsTx.join('; '));
  state.steps.externalPermit = { txID: tx.txID, status: 'BROADCASTING', recordedAt: new Date().toISOString(), owner: owner.base58 };
  saveState();
  log({ event: 'broadcast', step: 'externalPermit', txID: tx.txID, owner: owner.base58 });
  const sent = await chain.broadcastOnce(await signer.trx.sign(tx));
  if (sent.result === false) {
    state.steps.externalPermit = { ...state.steps.externalPermit, status: 'REFUSED', message: `${sent.code}: ${sent.message}` };
    saveState();
    throw Error(`node refused the transaction (${sent.code}): ${sent.message}`);
  }
  const r = await waitFinal(tx.txID);
  if (!r) {
    state.steps.externalPermit.status = 'UNKNOWN';
    saveState();
    throw Error(`outcome of ${tx.txID} unknown after 2 minutes; use “查链”, do not resend`);
  }
  const checks = [];
  if (r.status === 'SUCCESS') {
    const [amt, exp, n] = await view(permit2, P2, 'allowance', [toEvm(owner.hex41), toEvm(usdt.hex41), toEvm(a.hex41)]);
    checks.push({ name: 'amount = uint160.max', pass: BigInt(amt) === expected.amount, detail: amt.toString() });
    checks.push({ name: 'expiration = uint48.max', pass: BigInt(exp) === expected.expiration, detail: exp.toString() });
    checks.push({ name: 'nonce = prior + 1', pass: BigInt(n) === expected.nonce, detail: n.toString() });
  }
  state.steps.externalPermit = { ...state.steps.externalPermit, status: r.status, blockNumber: r.blockNumber, energy: r.energy, feeSun: r.feeSun, revert: r.revert ?? null, checks };
  saveState();
  delete pending.externalPermit;
  log({ event: 'result', step: 'externalPermit', txID: tx.txID, status: r.status, energy: r.energy });
  return { step: 'externalPermit', ...state.steps.externalPermit };
}

// ------------------------------------------------------------------ local-wallet (optional: set up with `node scripts/local-wallet-admin.mjs setup-web`)
// A broken local-wallet configuration disables only /local-wallet; /wallet-transfer and the rest keep running.
const localWalletStore = openLocalWalletStore({ db: sponsorStore.db, tx: (work) => sponsorStore.tx(work) });
let localWalletAuth = null;
let localWalletSigner = null;
let localWallet = null;
let localWalletOwner = null;
/** null when enabled or not configured; else { code, reasons } shown on the page. */
let localWalletDisabled = null;
let localWalletLeaseTimer = null;
let localWalletLeaseLost = false;
/** TronLink password-unlock runtime (null unless keySource is TRONLINK and the snapshot is trusted). */
let tronlinkRuntime = null;
let tronlinkPasskey = null;
let originalNativeUnlock = null;
let localControl = null;
let controlPairing = null;
let localControlTimer = null;
let tronlinkUnlockable = false;
/** Service of the last unlock, kept after lock for plan sync only (its signer is disabled). */
let lockedLocalWallet = null;
let shuttingDown = false;
function localWalletLeaseHeld() {
  if (!localWalletSigner || localWalletLeaseLost) return false;
  try {
    return localWalletStore.leaseHeldBy(LOCAL_WALLET_HOLDER);
  } catch {
    return false;
  }
}
const localWalletRuntimeProblems = () => {
  if (localControl?.pending()) return ['本机锁定请求处理中，签名与广播停止'];
  if (localWalletDisabled) return [...localWalletDisabled.reasons];
  if (tronlinkUnlockable && !localWalletSigner) return [TRONLINK_LOCKED_MESSAGE];
  if (!localWalletLeaseHeld()) return ['本服务已失去签名身份租约（另一个进程或 setup 持有），签名与广播已停止'];
  // Pure check: this runs inside the signing claim transaction, so it must not lock (and write) from here.
  if (tronlinkRuntime) return tronlinkRuntime.signProblems();
  return [];
};
const stopLocalWalletLeaseTimer = () => {
  if (localWalletLeaseTimer) {
    clearInterval(localWalletLeaseTimer);
    localWalletLeaseTimer = null;
  }
};
const startLocalWalletLeaseTimer = () => {
  stopLocalWalletLeaseTimer();
  localWalletLeaseLost = false;
  localWalletLeaseTimer = setInterval(() => {
    try {
      if (!localWalletStore.renewLease({ holder: LOCAL_WALLET_HOLDER, ttlMs: LEASE_TTL_MS.SERVER }).ok && !localWalletLeaseLost) {
        localWalletLeaseLost = true;
        console.error('Local-wallet identity lease LOST: signing and rebroadcast stopped until restart.');
        if (tronlinkRuntime) {
          tronlinkRuntime.lock({ reason: 'LEASE_LOST' });
          detachLocalWalletOnLock();
        } else {
          localWalletSigner = null;
          localWallet = null;
        }
      }
    } catch (e) {
      console.error('Local-wallet lease renewal failed:', e?.message ?? String(e));
    }
  }, LEASE_RENEW_MS.SERVER);
};
const attachLocalWalletAfterUnlock = (signer) => {
  localWalletSigner = signer;
  localWalletOwner = signer.owner;
  const lease = localWalletStore.acquireLease({ holder: LOCAL_WALLET_HOLDER, purpose: 'SERVER', pid: process.pid, ttlMs: LEASE_TTL_MS.SERVER });
  if (!lease.ok) {
    tronlinkRuntime?.lock({ reason: 'LEASE_HELD' });
    detachLocalWalletOnLock();
    throw Error(`签名身份正被 ${lease.lease?.purpose ?? '其他进程'}（PID ${lease.lease?.pid ?? '—'}）占用`);
  }
  startLocalWalletLeaseTimer();
  localWallet = createLocalWalletService({
    store: localWalletStore,
    auth: localWalletAuth,
    signer: localWalletSigner,
    native: nativePermission,
    usdt,
    toAddress: (raw, label) => tronAddressOrThrow(raw, label),
    chainId: NILE.chainId,
    network: 'Nile',
    runExclusive: withSponsorLock,
    log: (entry) => log(entry),
  });
  lockedLocalWallet = null;
  // Plans left from an earlier unlock (submitted ones keep querying their original txID; never re-signed here).
  const svc = localWallet;
  withSponsorLock(() => svc.syncOpenPlans()).catch((e) => console.error('Local-wallet plan sync after unlock failed:', e?.message ?? String(e)));
};
/**
 * Idempotent; reached from every TRONLINK lock path (runtime onLock). The signer is already disabled by the runtime.
 * The old service stays reachable for plan sync only: unsigned plans stop (their sessions were revoked) and submitted
 * ones keep querying the original txID, so a lock never causes a second transfer.
 */
const detachLocalWalletOnLock = () => {
  controlPairing?.clear();
  originalNativeUnlock?.cancel();
  tronlinkPasskey?.cancel();
  stopLocalWalletLeaseTimer();
  try { localWalletStore.releaseLease(LOCAL_WALLET_HOLDER); } catch { /* already free */ }
  const svc = localWallet;
  localWalletSigner = null;
  localWallet = null;
  localWalletLeaseLost = false;
  if (svc) lockedLocalWallet = svc;
  if (svc && !shuttingDown) {
    withSponsorLock(() => svc.syncOpenPlans()).catch((e) => console.error('Local-wallet plan sync after lock failed:', e?.message ?? String(e)));
  }
};
const SETUP_HINT = `node scripts/local-wallet-admin.mjs setup-web${paths.instance ? ` --instance ${paths.instance}` : ''}`;
const instanceConfigProblems = instanceOwnerConfigProblems(paths, fs.existsSync(OWNER_ENV_FILE) ? fs.readFileSync(OWNER_ENV_FILE, 'utf8') : '');
if (instanceConfigProblems.length) {
  localWalletDisabled = { code: 'INSTANCE_CONFIG', reasons: instanceConfigProblems };
  console.warn(`Local-wallet DISABLED [INSTANCE_CONFIG]: ${instanceConfigProblems.join('; ')} (other pages keep running)`);
} else {
  const boot = await bootstrapLocalWalletIdentity({
    store: localWalletStore,
    holder: LOCAL_WALLET_HOLDER,
    initTokenFile: LOCAL_WALLET_INIT_TOKEN_FILE,
    acl: defaultAcl(),
    log: (entry) => log(entry),
    envFile: OWNER_ENV_FILE,
    repoRoot: paths.repoRoot,
    dbFile: SPONSOR_DB_FILE,
    chain,
    expectedChainId: NILE.chainId,
    signerOptions: {
      toAddress: (raw, label) => tronAddressOrThrow(raw, label),
      store: localWalletStore,
      holder: LOCAL_WALLET_HOLDER,
      policy: {
        tokenHex41: usdt.hex41,
        maxFeeLimitSun: LAYER1_FEE_LIMIT,
        maxWindowMs: USER_CALL_MAX_WINDOW_MS,
        minRemainingMs: 30_000,
        blockers: (plan, opts) => (localWalletAuth ? localWalletAuth.signingBlockers(plan, opts) : ['本地钱包未启用']),
      },
    },
  });
  if (!boot.configured) {
    console.log(`Local-wallet not configured (run \`${SETUP_HINT}\` to import A).`);
  } else if (boot.unlockable && boot.keySource === 'TRONLINK' && boot.owner && boot.tronlinkFile) {
    tronlinkUnlockable = true;
    localWalletOwner = boot.owner;
    localWalletAuth = createLocalWalletAuth({
      store: localWalletStore,
      owner: localWalletOwner,
      origin: ORIGIN,
      rpID: RP_ID,
      log: (entry) => log(entry),
      runtimeProblems: localWalletRuntimeProblems,
      onInitConsumed: () => fs.rmSync(LOCAL_WALLET_INIT_TOKEN_FILE, { force: true }),
    });
    // Bytes trusted at boot. Any later change (OWNER / key source / path in the instance env, or a re-imported
    // snapshot) locks the wallet and refuses unlock until a restart re-checks the new configuration.
    const fileDigest = (file) => {
      try {
        return createHash('sha256').update(fs.readFileSync(file)).digest('hex');
      } catch (e) {
        return `UNREADABLE:${e?.code ?? 'ERROR'}`;
      }
    };
    const bootEnvDigest = fileDigest(OWNER_ENV_FILE);
    const bootSnapshotDigest = fileDigest(boot.tronlinkFile);
    const bootOriginalEnvelopeDigest = fileDigest(`${boot.tronlinkFile}.original-envelope.json`);
    const expectedSourceVersion = boot.report?.tronlink?.ciphertextSha256 ?? null;
    tronlinkRuntime = createTronlinkUnlockRuntime({
      keyringFile: boot.tronlinkFile,
      owner: localWalletOwner,
      store: localWalletStore,
      auth: localWalletAuth,
      expectedSourceVersion,
      runId: randomBytes(12).toString('hex'),
      instanceId: paths.instance ?? 'default',
      configDigest: bootEnvDigest,
      broadcastEnabled,
      configProbe: () => [
        ...(fileDigest(OWNER_ENV_FILE) !== bootEnvDigest ? ['实例配置文件已修改'] : []),
        ...(fileDigest(boot.tronlinkFile) !== bootSnapshotDigest ? ['TronLink 密文快照已替换或修改'] : []),
        ...(fileDigest(`${boot.tronlinkFile}.original-envelope.json`) !== bootOriginalEnvelopeDigest ? ['原版封装文件已变更，请重启服务'] : []),
      ],
      onLock: () => detachLocalWalletOnLock(),
      getAccount: (hex41) => chain.getAccount(hex41),
      toAddress: (raw, label) => tronAddressOrThrow(raw, label),
      signerOptions: {
        store: localWalletStore,
        holder: LOCAL_WALLET_HOLDER,
        policy: {
          tokenHex41: usdt.hex41,
          maxFeeLimitSun: LAYER1_FEE_LIMIT,
          maxWindowMs: USER_CALL_MAX_WINDOW_MS,
          minRemainingMs: 30_000,
          blockers: (plan, opts) => (localWalletAuth ? localWalletAuth.signingBlockers(plan, opts) : ['本地钱包未启用']),
        },
      },
      log: (line) => console.log(line),
    });
    tronlinkPasskey = passwordOnly ? null : createTronlinkPasskeyManager({
      file: `${boot.tronlinkFile}.passkey.json`, ownerHex41: localWalletOwner.hex41,
      sourceVersion: expectedSourceVersion, rpID: RP_ID, origin: ORIGIN,
      runtime: tronlinkRuntime, acl: defaultAcl(), repoRoot: paths.repoRoot,
    });
    originalNativeUnlock = passwordOnly ? null : createOriginalNativeUnlockManager({
      file: `${boot.tronlinkFile}.original-envelope.json`, ownerHex41: localWalletOwner.hex41,
      sourceVersion: expectedSourceVersion, runtime: tronlinkRuntime, acl: defaultAcl(),
    });
    console.log(`Local-wallet TronLink source LOCKED on ${ORIGIN}/local-wallet (A ${localWalletOwner.base58}; unlock with wallet password; broadcast ${broadcastEnabled ? 'ENABLED' : 'disabled'})`);
    console.log(`Local-wallet provenance: runId ${tronlinkRuntime.runId}; instance ${paths.instance ?? 'default'}; configVersion ${localWalletStore.currentConfigVersion()}; sourceVersion ${expectedSourceVersion ? `${expectedSourceVersion.slice(0, 12)}…` : 'unknown'}`);
    afterSponsorRecovery = async () => {
      const svc = localWallet ?? lockedLocalWallet;
      if (!svc) return;
      try {
        await svc.syncOpenPlans();
      } catch (e) {
        console.error('Local-wallet plan sync after recovery failed:', e?.message ?? String(e));
      }
    };
  } else if (!boot.enabled) {
    localWalletDisabled = boot.disabled;
    console.warn(`Local-wallet DISABLED [${boot.disabled.code}]: ${boot.disabled.reasons.join('; ')} (other pages keep running)`);
  } else {
    localWalletSigner = boot.signer;
    localWalletOwner = localWalletSigner.owner;
    startLocalWalletLeaseTimer();
    localWalletAuth = createLocalWalletAuth({
      store: localWalletStore,
      owner: localWalletOwner,
      origin: ORIGIN,
      rpID: RP_ID,
      log: (entry) => log(entry),
      runtimeProblems: localWalletRuntimeProblems,
      onInitConsumed: () => fs.rmSync(LOCAL_WALLET_INIT_TOKEN_FILE, { force: true }),
    });
    localWallet = createLocalWalletService({
      store: localWalletStore,
      auth: localWalletAuth,
      signer: localWalletSigner,
      native: nativePermission,
      usdt,
      toAddress: (raw, label) => tronAddressOrThrow(raw, label),
      chainId: NILE.chainId,
      network: 'Nile',
      runExclusive: withSponsorLock,
      log: (entry) => log(entry),
    });
    if (boot.init?.state === 'ROTATED') console.log(`Local-wallet init token written to ${shownPath(LOCAL_WALLET_INIT_TOKEN_FILE)} (consume it on /local-wallet).`);
    if (boot.init?.state === 'REUSED') console.log(`Local-wallet init token unchanged in ${shownPath(LOCAL_WALLET_INIT_TOKEN_FILE)}.`);
    if (!localWalletSigner.status().ready) console.warn('Local-wallet signer not ready:', localWalletSigner.status().problems.join('; '));
    afterSponsorRecovery = async () => {
      try {
        await localWallet.syncOpenPlans();
      } catch (e) {
        console.error('Local-wallet plan sync after recovery failed:', e?.message ?? String(e));
      }
    };
  }
}

// OS-local DB authority is deliberately limited to status and lock, never session export/unlock/transfer.
if (tronlinkRuntime && paths.instance) {
  controlPairing = createControlPairing({auth:localWalletAuth,store:localWalletStore,ready:()=>!!tronlinkRuntime.getSigner()&&!localControl?.pending()});
  localControl = createLocalControl({
    db: sponsorStore.db, runId: tronlinkRuntime.runId,
    status: () => ({ instance: paths.instance, owner: localWalletOwner.base58,
      locked: tronlinkRuntime.publicStatus().locked, broadcastEnabled, signingPaused: localWalletStore.getFlag('SIGNING_PAUSED') === '1',
      activeSessions: Number(sponsorStore.db.prepare('SELECT COUNT(*) AS n FROM lw_sessions s JOIN lw_users u ON u.user_id=s.user_id WHERE s.revoked_at IS NULL AND s.expires_at_ms > ? AND u.disabled=0').get(Date.now()).n) }),
    lock: () => {
      tronlinkRuntime.lock({ reason: 'LOCAL_ADMIN' });
      detachLocalWalletOnLock();
      sponsorStore.db.prepare('UPDATE lw_sessions SET revoked_at=? WHERE revoked_at IS NULL').run(new Date().toISOString());
    },
  });
  localControlTimer = setInterval(() => {
    try { localControl.tick(); }
    catch (e) {
      tronlinkRuntime.lock({ reason: 'CONTROL_ERROR' });
      console.error('本机状态同步失败；钱包已锁定：', e?.code ?? 'CONTROL_ERROR');
    }
  }, 1000);
  localControlTimer.unref();
}

if(passwordOnly&&!tronlinkRuntime)throw Error('密码解锁模式需要本实例的 TronLink 密文来源');

const requireLocalWallet = () => {
  if (tronlinkRuntime && localWallet) {
    const problems = tronlinkRuntime.unlockProblems();
    if (problems.length) throw Error(problems.join('；'));
  }
  if (localWallet) return;
  if (tronlinkUnlockable && tronlinkRuntime) {
    throw Error('钱包已锁定：请先用密码或已绑定的通行密钥解锁');
  }
  throw Error(localWalletDisabled ? `本地钱包已停用：${localWalletDisabled.reasons.join('；')}` : `本服务未配置本地钱包（运行 ${SETUP_HINT}）`);
};
/** TRONLINK logs in only by password unlock: a passkey would give a session without the wallet password. */
const refusePasskeyForTronlink = () => {
  if (tronlinkRuntime) throw Error('TronLink 密钥来源只能用原 TronLink 密码解锁登录；不支持通行密钥注册或登录');
};
const requireLocalWalletAuth = () => {
  if (!localWalletAuth) {
    throw Error(localWalletDisabled ? `本地钱包已停用：${localWalletDisabled.reasons.join('；')}` : `本服务未配置本地钱包（运行 ${SETUP_HINT}）`);
  }
};
const sessionFromRequest = (req) => {
  if (!localWalletAuth) return null;
  const cookies = parseCookieHeader(req.headers.cookie);
  return localWalletAuth.readSession(cookies[LOCAL_WALLET_SESSION_COOKIE]);
};
const sendJsonWithSession = (res, status, body, sessionOut = null) => {
  const headers = { ...securityHeaders, 'Content-Type': 'application/json; charset=utf-8' };
  if (sessionOut?.token) {
    headers['Set-Cookie'] = sessionCookieHeader(LOCAL_WALLET_SESSION_COOKIE, sessionOut.token, {
      maxAgeSec: Math.max(1, Math.floor(((sessionOut.expiresAtMs ?? Date.now()) - Date.now()) / 1000)),
    });
  }
  if (sessionOut?.clear) {
    headers['Set-Cookie'] = sessionCookieHeader(LOCAL_WALLET_SESSION_COOKIE, '', { clear: true });
  }
  res.writeHead(status, headers).end(JSON.stringify(body, (k, v) => (typeof v === 'bigint' ? v.toString() : v)));
};

let busy = false;
const postRoutes = {
  '/register': register,
  '/reset': () => reset(),
  '/v11/register/status': () => v11RegisterStatus(),
  '/v11/register/slot': v11RegisterSlotKeepingSpki,
  '/v11/register/clear': v11RegisterClear,
  '/v11/register/prove-prepare': v11ProvePrepare,
  '/v11/register/prove-assert': v11ProveAssert,
  '/v11/account/adopt-status': () => v11AdoptStatus(),
  '/v11/account/adopt': v11AdoptAccount,
  '/agent/grant-draft': () => agentGrantDraftFill(),
  '/prepare': prepare,
  '/assertion': assertion,
  '/relay': relay,
  '/recheck': recheck,
  '/external/status': externalStatus,
  '/external/layer1-prepare': externalLayer1Prepare,
  '/external/layer1-broadcast': externalLayer1Broadcast,
  '/external/layer1-confirm': externalLayer1Confirm,
  '/external/permit-prepare': externalPermitPrepare,
  '/external/permit-relay': externalPermitRelay,
  '/direct/status': directStatus,
  '/direct/approve-prepare': directApprovePrepare,
  '/direct/approve-broadcast': directApproveBroadcast,
  '/direct/approve-confirm': directApproveConfirm,
  '/direct/sponsor-status': directSponsorStatus,
  '/direct/sponsor-cancel': directSponsorCancel,
  '/wallet-transfer/status': (b) => nativePermission.walletStatus(b),
  '/wallet-transfer/prepare': (b) => withSponsorLock(() => nativePermission.walletTransferPrepare(b)),
  '/wallet-transfer/broadcast': (b) => withSponsorLock(() => nativePermission.walletTransferBroadcast(b)),
  '/wallet-transfer/task-status': (b) => withSponsorLock(() => nativePermission.walletTaskStatus(b)),
  '/wallet-transfer/cancel': (b) => withSponsorLock(() => nativePermission.walletCancel(b)),
};

/** Authenticated local-wallet / auth POSTs: session from cookie, CSRF for state changes, optional Set-Cookie. */
async function handleLocalWalletPost(pathname, body, req) {
  requireLocalWalletAuth();
  const session = sessionFromRequest(req);
  authorizeLocalWalletPost({ pathname, session, csrfHeader: req.headers['x-csrf-token'], requireCsrf: localWalletAuth.requireCsrf });
  switch (pathname) {
    case '/local-wallet/control/pair': {
      if (!controlPairing || body?.confirm !== true || Object.keys(body).length !== 1) throw Error('请明确授权本机管理端访问会话及转账权限');
      return controlPairing.begin(session);
    }
    case '/local-wallet/control/connect': {
      if (!controlPairing || typeof body?.code !== 'string' || Object.keys(body).length !== 1) throw Error('本机管理连接请求无效');
      const out = controlPairing.connect(body.code);
      return {ok:true,csrfToken:out.session.csrfToken,__sessionOut:out.session};
    }
    case '/local-wallet/original-passkey/unlock': {
      if (!originalNativeUnlock || body == null || Object.getPrototypeOf(body) !== Object.prototype || Object.keys(body).length) throw Error('原凭据授权请求不正确');
      const out = await originalNativeUnlock.unlock();
      if (!out.idempotent) attachLocalWalletAfterUnlock(tronlinkRuntime.getSigner());
      return { ok: true, owner: out.owner, locked: out.locked, targetAccount: out.targetAccount,
        unlockMethod: 'ORIGINAL_NATIVE_PASSKEY', broadcastEnabled,
        csrfToken: out.session?.csrfToken, __sessionOut: out.session ?? null };
    }
    case '/local-wallet/passkey/register/options':
      if (!tronlinkPasskey) throw Error('当前来源不支持此通行密钥机制');
      return tronlinkPasskey.registerOptions();
    case '/local-wallet/passkey/register/verify':
      if (!tronlinkPasskey) throw Error('当前来源不支持此通行密钥机制');
      return tronlinkPasskey.registerVerify(body?.response);
    case '/local-wallet/passkey/bind/verify':
      if (!tronlinkPasskey) throw Error('当前来源不支持此通行密钥机制');
      return tronlinkPasskey.bindVerify(body?.response);
    case '/local-wallet/passkey/cancel':
      tronlinkPasskey?.cancel(); return { ok: true };
    case '/local-wallet/passkey/unlock/options':
      if (!tronlinkPasskey) throw Error('当前来源不支持此通行密钥机制');
      return tronlinkPasskey.unlockOptions();
    case '/local-wallet/passkey/unlock/verify': {
      if (!tronlinkPasskey) throw Error('当前来源不支持此通行密钥机制');
      const out = await tronlinkPasskey.unlockVerify(body?.response);
      if (!out.idempotent) attachLocalWalletAfterUnlock(tronlinkRuntime.getSigner());
      return { ok: true, targetAccount: out.targetAccount, owner: out.owner, locked: out.locked,
        unlockExpiresAtMs: out.unlockExpiresAtMs, broadcastEnabled,
        csrfToken: out.session?.csrfToken, __sessionOut: out.session ?? null };
    }
    case '/local-wallet/unlock': {
      if (!tronlinkRuntime) throw Error('当前密钥来源不支持 TronLink 密码解锁');
      const password = body?.password;
      if (typeof password !== 'string' || !password) throw Error('请输入密码');
      const bytes = Buffer.from(password, 'utf8');
      try {
        if (bytes.length > TRONLINK_LIMITS.passwordBytes) throw Error('密码长度不正确');
        if (body && Object.prototype.hasOwnProperty.call(body, 'password')) body.password = '';
        const out = await tronlinkRuntime.unlock(bytes);
        if (!out.idempotent) attachLocalWalletAfterUnlock(tronlinkRuntime.getSigner());
        return {
          ok: true,
          passwordDecrypt: out.passwordDecrypt,
          targetAccount: out.targetAccount,
          owner: out.owner,
          locked: out.locked,
          unlockExpiresAtMs: out.unlockExpiresAtMs,
          broadcastEnabled,
          csrfToken: out.session?.csrfToken ?? undefined,
          __sessionOut: out.session ?? null,
        };
      } catch (e) {
        if (e?.code === 'DECRYPT_FAILED') {
          const err = Error(TRONLINK_UNLOCK_FAILED_MESSAGE);
          err.code = 'DECRYPT_FAILED';
          throw err;
        }
        throw e;
      } finally {
        bytes.fill(0);
      }
    }
    case '/local-wallet/lock': {
      if (tronlinkRuntime) {
        tronlinkRuntime.lock({ reason: 'USER' });
        detachLocalWalletOnLock();
      }
      if (session) localWalletAuth.logout(session);
      return { ok: true, locked: true, __sessionOut: { clear: true } };
    }
    case '/auth/register/options': refusePasskeyForTronlink(); return localWalletAuth.registerOptions(body, { session });
    case '/auth/register/verify': {
      refusePasskeyForTronlink();
      const out = await localWalletAuth.registerVerify(body, { session });
      return { ...out, __sessionOut: out.session ?? null };
    }
    case '/auth/login/options': refusePasskeyForTronlink(); return localWalletAuth.loginOptions(body);
    case '/auth/login/verify': {
      refusePasskeyForTronlink();
      const out = await localWalletAuth.loginVerify(body);
      return { ...out, __sessionOut: out.session ?? null };
    }
    case '/auth/logout': {
      localWalletAuth.logout(session);
      const stopping = localWallet ? localWallet.afterLogout(session) : {};
      if (tronlinkRuntime) {
        tronlinkRuntime.lock({ reason: 'LOGOUT' });
        detachLocalWalletOnLock();
      }
      return { ok: true, ...stopping, __sessionOut: { clear: true } };
    }
    case '/local-wallet/estimate': requireLocalWallet(); return localWallet.estimate(session, body);
    // The service takes the sponsor lock itself (the run continues in the background after this answer).
    case '/local-wallet/transfers': requireLocalWallet(); return localWallet.submitTransfer(session, body);
    case '/local-wallet/status': requireLocalWallet(); return localWallet.taskStatus(session, body);
    case '/local-wallet/cancel': requireLocalWallet(); return localWallet.cancel(session, body);
    case '/local-wallet/new-request-id': requireLocalWallet(); return { requestId: localWallet.newRequestId() };
    default: throw Error('Unknown local-wallet route');
  }
}
const walletTransferConfig = () => ({
  network: 'Nile',
  chainId: NILE.chainId,
  broadcastEnabled,
  relayer: relayer.base58,
  sponsorEnabled: resourceSponsor.enabled,
  bandwidthMode: SPONSOR_BANDWIDTH_MODE,
  usdt: { symbol: usdt.symbol, address: usdt.base58, hex41: usdt.hex41, decimals: usdt.decimals },
  feeLimit: LAYER1_FEE_LIMIT,
  windowMs: USER_CALL_MAX_WINDOW_MS,
});

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', ORIGIN);
  try {
    if (req.headers.host !== HOST_HEADER) {
      return res.writeHead(421, { ...securityHeaders, 'Content-Type': 'text/plain; charset=utf-8' }).end(`Open ${ORIGIN}/ (WebAuthn needs the host name "localhost", not an IP address).`);
    }
    if (req.method === 'POST') {
      if (req.headers.origin !== ORIGIN || !String(req.headers['content-type']).startsWith('application/json')) return sendJson(res, 403, { error: 'Forbidden' });
      if (busy) return sendJson(res, 409, { error: 'another request is running' });
      busy = true;
      try {
        console.log(new Date().toISOString(), 'POST', url.pathname);
        const body = JSON.parse(await readBody(req, 64 * 1024));
        if (LOCAL_WALLET_POST.has(url.pathname)) {
          const out = await handleLocalWalletPost(url.pathname, body, req);
          const sessionOut = out?.__sessionOut ?? null;
          if (out && Object.prototype.hasOwnProperty.call(out, '__sessionOut')) delete out.__sessionOut;
          return sendJsonWithSession(res, 200, out, sessionOut);
        }
        const route = postRoutes[url.pathname];
        if (!route) return sendJson(res, 404, { error: 'Unknown route' });
        return sendJson(res, 200, await route(body));
      } finally {
        busy = false;
      }
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405, { Allow: 'GET, HEAD, POST' }).end();
    if (url.pathname === '/config.json') return sendJson(res, 200, publicConfig());
    if (url.pathname === '/facts') return sendJson(res, 200, await facts());
    if (url.pathname === '/wallet-transfer/config.json') return sendJson(res, 200, walletTransferConfig());
    if (url.pathname === '/auth/session' || url.pathname === '/local-wallet/config.json') {
      if (!localWalletAuth) {
        return sendJson(res, 503, {
          error: localWalletDisabled ? '本地钱包已停用' : '本服务未配置本地钱包',
          configured: !!localWalletDisabled,
          disabled: localWalletDisabled,
          setupHint: `${SETUP_HINT} / check${paths.instance ? ` --instance ${paths.instance}` : ''}`,
          network: 'Nile',
          broadcastEnabled,
        });
      }
      if (tronlinkRuntime) tronlinkRuntime.unlockProblems();
      const session = sessionFromRequest(req);
      const tronlink = tronlinkRuntime ? tronlinkRuntime.publicStatus() : null;
      if (!localWallet || !localWalletSigner) {
        const view = localWalletAuth.sessionView(session);
        return sendJson(res, 200, {
          ...view,
          instance: paths.instance,
          passwordOnly,
          network: 'Nile',
          chainId: NILE.chainId,
          broadcastEnabled,
          origin: ORIGIN,
          rpId: RP_ID,
          keySource: tronlink ? 'TRONLINK' : null,
          tronlink,
          originalNative: originalNativeUnlock?.status() ?? null,
          tronlinkPasskey: tronlinkPasskey?.status() ?? null,
          locked: true,
          states: {
            keyLoaded: false,
            ownerCheck: 'LOCKED',
            userInitialized: localWalletStore.countUsers() > 0,
            signingPaused: localWalletStore.getFlag('SIGNING_PAUSED') === '1',
            leaseHeld: false,
            signingEnabled: false,
            broadcastEnabled,
            unlockable: tronlinkUnlockable,
          },
        });
      }
      const view = await localWallet.status(session);
      const signerStatus = localWalletSigner.status();
      const runtime = localWalletRuntimeProblems();
      const userInitialized = localWalletStore.countUsers() > 0;
      return sendJson(res, 200, {
        ...view,
        instance: paths.instance,
        passwordOnly,
        network: 'Nile',
        chainId: NILE.chainId,
        broadcastEnabled,
        origin: ORIGIN,
        rpId: RP_ID,
        keySource: tronlink ? 'TRONLINK' : null,
        tronlink,
        originalNative: originalNativeUnlock?.status() ?? null,
        tronlinkPasskey: tronlinkPasskey?.status() ?? null,
        locked: false,
        states: {
          keyLoaded: true,
          ownerCheck: signerStatus.ready ? 'PASS' : 'NOT_READY',
          userInitialized,
          signingPaused: localWalletStore.getFlag('SIGNING_PAUSED') === '1',
          leaseHeld: runtime.length === 0,
          signingEnabled: runtime.length === 0 && signerStatus.ready && userInitialized && localWalletStore.getFlag('SIGNING_PAUSED') !== '1',
          broadcastEnabled,
          unlockable: tronlinkUnlockable,
        },
      });
    }
    const route = staticRoutes[url.pathname];
    if (!route) return res.writeHead(404).end();
    const file = path.isAbsolute(route[0]) ? route[0] : path.join(here, route[0]);
    if (!fs.existsSync(file)) return res.writeHead(404).end();
    res.writeHead(200, { ...securityHeaders, 'Content-Security-Policy': staticWalletCsp({pathname:url.pathname,embedded:url.searchParams.get('embedded'),tronlink:!!route[2]}), 'Content-Type': route[1] });
    return res.end(req.method === 'HEAD' ? undefined : fs.readFileSync(file));
  } catch (e) {
    console.error(new Date().toISOString(), 'ERROR', req.method, url.pathname, e?.message ?? String(e));
    return sendJson(res, 500, { error: e?.message ?? String(e) });
  }
});

// Every sponsor transaction is stored before it is sent, so stopping mid-request is recovered on the next start.
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    shuttingDown = true;
    clearInterval(localControlTimer);
    try { localControl?.stop(); } catch { /* stale heartbeat expires */ }
    sponsorRecovery.stop();
    try { originalNativeUnlock?.cancel(); tronlinkPasskey?.cancel(); tronlinkRuntime?.dispose(); } catch { /* wipe best-effort */ }
    stopLocalWalletLeaseTimer();
    try {
      localWalletStore.releaseLease(LOCAL_WALLET_HOLDER);
    } catch { /* expires by TTL */ }
    sponsorStore.close();
    process.exit(0);
  });
}

server.listen(port, '127.0.0.1', () => {
  if (paths.instance) console.log(`Test instance "${paths.instance}": data in ${paths.dir} (A config ${path.basename(OWNER_ENV_FILE)}; shared Nile/R settings read from ../tron-policy/.env)`);
  console.log(`Nile passkey page on ${ORIGIN}/ (factory ${factory.base58}; relayer ${relayer.base58}; broadcast ${broadcastEnabled ? 'ENABLED' : 'disabled'}; account ${state?.account?.base58 ?? 'not registered'})`);
  if (localWalletOwner) console.log(`Local-wallet on ${ORIGIN}/local-wallet (A ${localWalletOwner.base58}; rpId ${RP_ID})`);
  // Startup: free plan slots whose resource tasks were already cancelled while this process was down.
  if (localWallet) {
    withSponsorLock(() => localWallet.syncOpenPlans()).catch((e) => {
      console.error('Local-wallet startup plan sync failed:', e?.message ?? String(e));
    });
  }
  // Periodic recovery (never overlapping); only with R's key can a recorded transaction be re-sent or reclaimed.
  if (broadcastEnabled) sponsorRecovery.start(SPONSOR_RECOVERY_INTERVAL_MS);
});
