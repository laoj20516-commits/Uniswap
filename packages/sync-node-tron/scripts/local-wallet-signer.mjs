// Local K1 signer for SERVER_OWNER_USDT_TRANSFER: loads A's private key from a protected local source, derives the
// address, checks it against the configured A and A's live plain owner permission, and signs only the transaction
// stored for a session-authorized plan — looked up by planId and claimed atomically. It is not a "sign this
// transaction" service. The key never appears in logs, responses or thrown messages.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { plainWalletProblems } from './native-permission-core.mjs';
import { AUTHORIZATION_METHODS, planDigest } from './local-wallet-core.mjs';
import { planTransactionProblems } from './local-wallet-tx.mjs';
import { provenanceContextProblems } from './local-wallet-provenance.mjs';
import { getDefaultSignPort, isTronlinkCoreSignEnabled } from './tronlink-core/sign-port.mjs';
import { getSharedUserStatisticsService } from './tronlink-core/user-statistics-node.mjs';
import {
  buildUsdtTransferStatisticsParams,
  safeRecordAsset,
  safeRecordTransaction,
} from './tronlink-core/user-statistics-hooks.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');

const HEX_KEY = /^[0-9a-fA-F]{64}$/;

/**
 * Read a 64-hex private key from `keyFile` (first non-comment line) or from `envFile` under `envName`.
 * Exactly one source: the caller resolves conflicts (local-wallet-config) before calling. Throws without echoing.
 */
export function loadOwnerPrivateKeyHex({ keyFile = null, envFile = null, envName = 'NILE_LOCAL_WALLET_OWNER_KEY', readEnvValue }) {
  if (keyFile && envFile) throw Error('owner key source is ambiguous (both keyFile and envFile given)');
  if (keyFile) {
    const file = path.resolve(keyFile);
    if (!fs.existsSync(file)) throw Error(`owner key file missing: ${path.basename(file)}`);
    const line = fs.readFileSync(file, 'utf8').split(/\r?\n/).map((l) => l.trim()).find((l) => l && !l.startsWith('#')) ?? '';
    const hex = line.replace(/^0x/i, '');
    if (!HEX_KEY.test(hex)) throw Error(`owner key file ${path.basename(file)} must contain one 64-hex-character line`);
    return hex.toLowerCase();
  }
  if (envFile && typeof readEnvValue === 'function') {
    const raw = readEnvValue(envFile, envName) ?? '';
    const hex = String(raw).trim().replace(/^0x/i, '');
    if (!HEX_KEY.test(hex)) throw Error(`${envName} in ${path.basename(envFile)} must be 64 hex characters`);
    return hex.toLowerCase();
  }
  throw Error('no owner key source configured (keyFile or envFile+envName)');
}

/**
 * @param {object} opts
 * @param {string} opts.privateKeyHex  64 hex chars, no 0x; never logged
 * @param {{ hex41: string, base58: string }} opts.expectedOwner  configured A
 * @param {(hex41: string) => Promise<object>} opts.getAccount  wallet/getaccount
 * @param {(text: string, label: string) => { hex41: string, base58: string }} opts.toAddress
 * @param {ReturnType<import('./local-wallet-store.mjs').openLocalWalletStore>} [opts.store]  needed for signing
 * @param {string} [opts.holder]  identity-lease holder recorded on each claim
 * @param {{ tokenHex41: string, maxFeeLimitSun: number, maxWindowMs: number, minRemainingMs?: number, authorizationMethods?: string[], blockers: (plan: object, opts?: { phase: 'sign' | 'broadcast' }) => string[] }} [opts.policy]
 * @param {{ keySource: string, runId: string, unlockId: string, ownerHex41: string, configVersion: number, sourceVersion: string }} [opts.provenance]
 *   set by the unlock path that decrypted the key (never from a request); every claim is checked against its records
 */
export function createLocalWalletSigner({
  privateKeyHex, expectedOwner, getAccount, toAddress, nowMs = () => Date.now(), store = null, holder = 'local', policy = null, provenance = null, signPort = null,
}) {
  if (!HEX_KEY.test(privateKeyHex)) throw Error('owner private key must be 64 hex characters');
  const port = signPort || (isTronlinkCoreSignEnabled() ? getDefaultSignPort() : null);
  const statsSvc = getSharedUserStatisticsService();
  let signingKey = new ethers.SigningKey('0x' + privateKeyHex);
  const derivedHex41 = '41' + ethers.computeAddress(signingKey.publicKey).slice(2).toLowerCase();
  if (derivedHex41 !== expectedOwner.hex41.toLowerCase()) {
    signingKey = null;
    throw Error(`owner key derives ${toAddress(derivedHex41, 'derived').base58}, not configured A ${expectedOwner.base58}`);
  }
  let boundProvenance = null;
  if (provenance != null) {
    const problems = provenanceContextProblems(provenance, { derivedHex41, configVersion: store ? store.currentConfigVersion() : null });
    if (problems.length) {
      signingKey = null;
      throw Error(`签名器来源上下文无效：${problems.join('；')}`);
    }
    const { keySource, runId, unlockId, ownerHex41, configVersion, sourceVersion } = provenance;
    boundProvenance = Object.freeze({ keySource, runId, unlockId, ownerHex41, configVersion, sourceVersion });
  }
  const allowedMethods = policy?.authorizationMethods ?? AUTHORIZATION_METHODS;
  // Released on lock: a run that still holds this object must not sign after the wallet was locked.
  let disabledReason = null;
  let ready = false;
  let lastCheckAt = 0;
  let lastProblems = ['signer not checked yet'];

  /** Re-read A's owner permission; refuse when it is not a plain single-key wallet owned by this key. */
  async function refreshOwnerPermission({ maxAgeMs = 0 } = {}) {
    if (ready && maxAgeMs > 0 && nowMs() - lastCheckAt < maxAgeMs) return { ok: true, problems: [] };
    const account = await getAccount(expectedOwner.hex41);
    const problems = plainWalletProblems(account, expectedOwner.hex41);
    lastCheckAt = nowMs();
    lastProblems = problems;
    ready = problems.length === 0;
    return { ok: ready, problems };
  }

  async function assertReady() {
    const live = await refreshOwnerPermission();
    if (!live.ok) throw Error(`A 的 owner 权限不符合本机签名条件：${live.problems.join('；')}；签名服务已停止对本地址签名`);
  }

  /**
   * Sign the transaction stored for `planId`. Re-reads A's owner permission, then in one database write re-reads the
   * plan, the operation and its task, checks approval / pause / config version / identity lease / the transaction
   * bytes against the plan, and claims the operation. Only then adds A's one signature.
   */
  async function signApprovedPlan(planId, { operationId }) {
    if (disabledReason) throw Error(`拒绝签名：签名器已释放（${disabledReason}）`);
    if (!store || !policy) throw Error('signer is not configured for plan signing');
    await assertReady();
    const claim = store.claimSigning({
      planId: String(planId ?? ''),
      operationId: String(operationId ?? ''),
      holder,
      provenance: boundProvenance,
      verify: (plan, op, task) => {
        const problems = [];
        if (disabledReason) problems.push(`签名器已释放（${disabledReason}）`);
        if (plan.ownerHex41 !== expectedOwner.hex41 || task?.ownerHex41 !== expectedOwner.hex41) problems.push('计划或任务的 A 不是本签名密钥的地址');
        if (!allowedMethods.includes(plan.authorizationMethod)) problems.push(`授权方式 ${plan.authorizationMethod ?? '无'} 不能用于本机签名`);
        let digest = null;
        try {
          digest = planDigest(plan);
        } catch { /* malformed stored terms */ }
        if (!digest || digest !== plan.digestHex || plan.authorizedPlanHash !== plan.digestHex) problems.push('计划摘要与内容或授权记录不一致');
        problems.push(...policy.blockers(plan, { phase: 'sign' }));
        problems.push(...planTransactionProblems(plan, op.unsignedTx, {
          tokenHex41: policy.tokenHex41,
          maxFeeLimitSun: policy.maxFeeLimitSun,
          maxWindowMs: policy.maxWindowMs,
          minRemainingMs: policy.minRemainingMs ?? 0,
          nowMs: nowMs(),
          expectedTxID: op.txID,
        }));
        return problems;
      },
    });
    if (!claim.ok) throw Error(`拒绝签名：${claim.problems.join('；')}`);
    const failClaim = () => {
      if (boundProvenance) {
        try {
          store.markSignAttemptFailed({ operationId: claim.op.operationId, unlockId: boundProvenance.unlockId, reasonCode: 'SIGN_ERROR' });
        } catch { /* the claim stays CLAIMED: never SIGNED without a stored copy */ }
      }
    };
    if (!signingKey) {
      failClaim();
      throw Error('拒绝签名：签名器已释放');
    }
    const tx = claim.op.unsignedTx;
    try {
      let signed;
      if (port) {
        signed = await port.signTransaction(tx, privateKeyHex);
      } else {
        // Tron signatures are 65-byte r||s||v without the 0x prefix.
        const sig = signingKey.sign('0x' + tx.txID);
        signed = { ...tx, signature: [sig.serialized.slice(2)] };
      }
      if (statsSvc?.enabled) {
        const amount = claim.op?.planSnapshot?.amount ?? claim.plan?.terms?.amount;
        void safeRecordTransaction(
          statsSvc,
          buildUsdtTransferStatisticsParams({
            address: expectedOwner.hex41,
            tx: signed,
            tokenAmountSun: amount,
          }),
        ).then(() => safeRecordAsset(statsSvc, expectedOwner.hex41, 'tron'));
      }
      return signed;
    } catch {
      failClaim();
      throw Error('签名失败；未保存、未广播');
    }
  }

  return {
    owner: expectedOwner,
    derivedHex41,
    /** Immutable context of the unlock that built this signer (null for FILE / ENV / VAULT signers). */
    provenance: boundProvenance,
    /** Public status only: never includes key material. */
    status: () => ({
      owner: expectedOwner.base58,
      ready: ready && !disabledReason,
      problems: disabledReason ? [`签名器已释放（${disabledReason}）`] : ready ? [] : [...lastProblems],
      checkedAt: lastCheckAt ? new Date(lastCheckAt).toISOString() : null,
    }),
    refreshOwnerPermission,
    assertReady,
    signApprovedPlan,
    /** Irreversible: drop the key reference; every later signApprovedPlan refuses. */
    disable: (reason = 'LOCK') => {
      if (!disabledReason) disabledReason = String(reason);
      signingKey = null;
    },
    get disabled() { return !!disabledReason; },
  };
}
