// Native-permission route: assets stay in A; one extra active permission `business` (K weight 1, threshold 1,
// TriggerSmartContract only) lets K sign A's USDT transfers in TronLink; R only funds A's fixed-fee TRX gap,
// delegates resources and broadcasts. TronLink's passkey only unlocks the wallet; no SyncAccount, Permit2 or
// on-chain P-256 verifier is involved, and every transfer is still confirmed by K in the wallet.
//
//   NATIVE_PERMISSION_SETUP  read A's permissions → reuse an identical `business`, report a differing one, or build an
//                            AccountPermissionUpdate that keeps owner + every active exactly as read and appends
//                            `business`; A's owner key signs; the chain's assigned id is read back, never assumed.
//   NATIVE_USDT_TRANSFER     A → USDT.transfer(B, amount) under the live business Permission_id; K signs; checked
//                            against the recorded raw_data, K's recovered address, getsignweight, the live permission
//                            and expiry before the one broadcast; confirmed by the receipt and the Transfer event.
//   WALLET_USDT_TRANSFER     the same transfer signed by A's own key under the default owner permission (id 0): no K,
//                            no business permission, no permission fee. Only a plain single-key wallet (owner = A
//                            alone) is accepted; native multi-sign accounts are refused, not treated as single-signer.
//   SERVER_OWNER_USDT_TRANSFER  the wallet transfer signed by this service with A's key (local-wallet-signer) for a
//                            plan the user approved with a passkey; the caller supplies `sign` and the approval check.
//
// All three USDT transfer modes resolve a virtual deposit address entered as B (virtual-address-core, scoped by this
// service's chainId) to its mapped receiver before anything is built: the transaction, the receipt check and the
// Transfer event all use the receiver. A mapping for another network is ignored.
//
// The chain cannot narrow TriggerSmartContract to USDT / B / amount: K can sign any contract call for A. This module
// only builds and relays the transfer it checked; it is not a substitute for that on-chain limit.
// Every R transaction and every wallet-signed transaction is ledgered in resource-sponsor-store before broadcast; an
// unknown result is resolved by its txID, never answered with a second transaction.
import {
  BUSINESS_PERMISSION_NAME,
  CONTRACT_TYPE_TRIGGER_SMART_CONTRACT,
  NATIVE_PERMISSION_SETUP,
  NATIVE_USDT_TRANSFER,
  OWNER_PERMISSION_ID,
  SERVER_OWNER_USDT_TRANSFER,
  WALLET_USDT_TRANSFER,
  accountPermissionSnapshot,
  buildBusinessPermissionPlan,
  businessPermissionProblems,
  businessPermissionSummary,
  checkNativeTransferTx,
  checkPermissionUpdateTx,
  findBusinessPermission,
  parseTokenAmount,
  permissionUpdateFeeSun,
  plainWalletProblems,
  signWeightProblems,
  tallyAgainstPermission,
  txSigners,
  usdtTransferCalldata,
  verifyNativeTransferTransaction,
  verifyPermissionUpdateResult,
  verifyPermissionUpdateTransaction,
} from './native-permission-core.mjs';
import { callerEnergyShare, contractEnergyTerms, originEnergyAvailable, pointsWithMargin } from './resource-sponsor-core.mjs';
import { appendsOneSignature } from './gov-core.mjs';
import { VIRTUAL_DEPOSIT_ADDRESSES, virtualReceiverOf } from './virtual-address-core.mjs';

export const NATIVE_REQUEST_ID = /^[A-Za-z0-9_-]{8,100}$/;
const SENT = ['BROADCASTING', 'SUBMITTED', 'UNKNOWN'];
const OPEN_WALLET_STATES = ['PREPARED', 'SIGNED'];
const PERMISSION_UPDATE = 'PERMISSION_UPDATE';
const NATIVE_TRANSFER = 'NATIVE_TRANSFER';
const WALLET_TRANSFER = 'WALLET_TRANSFER';
const SERVER_TRANSFER = 'SERVER_TRANSFER';
const TRANSFER_KIND = Object.freeze({
  [NATIVE_USDT_TRANSFER]: NATIVE_TRANSFER, [WALLET_USDT_TRANSFER]: WALLET_TRANSFER, [SERVER_OWNER_USDT_TRANSFER]: SERVER_TRANSFER,
});
const TRANSFER_KINDS = Object.values(TRANSFER_KIND);
const SIGNED_KINDS = [PERMISSION_UPDATE, ...TRANSFER_KINDS];
const SERVICE_MODES = [NATIVE_PERMISSION_SETUP, NATIVE_USDT_TRANSFER, WALLET_USDT_TRANSFER];
/** A signs under its own owner permission (id 0): in TronLink, or by this service after a passkey approval. */
const OWNER_SIGNED_MODES = [WALLET_USDT_TRANSFER, SERVER_OWNER_USDT_TRANSFER];
const PHASE = Object.freeze({ [NATIVE_USDT_TRANSFER]: 'native-transfer', [WALLET_USDT_TRANSFER]: 'wallet-transfer', [SERVER_OWNER_USDT_TRANSFER]: 'server-transfer' });

const isAccountPresent = (a) => !!a && typeof a === 'object' && !!a.address;
const chainFinal = (op) => op.chainState === 'SUCCESS' || op.chainState === 'FAILED';
const canonicalJson = (v) => JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));

/**
 * On-chain evidence for the two wallet-signed kinds, handed to createResourceSponsor({ ownerEvidence }).
 * PERMISSION_UPDATE also records the business Permission_id the chain actually assigned.
 */
export function createNativePermissionEvidence({ chain, ethers }) {
  /** A's own transfer: the checked body and Transfer event, carrying exactly one signature, recovered to A. */
  const ownerSignedTransfer = async (op, tx, info) => {
    const e = op.expected ?? {};
    const body = verifyNativeTransferTransaction(ethers, tx, info, {
      txID: op.txID, ownerHex41: e.ownerHex41, tokenHex41: e.tokenHex41, toHex41: e.toHex41,
      amount: BigInt(e.amount), permissionId: OWNER_PERMISSION_ID, ownerSigned: true, feeLimit: e.feeLimit,
    });
    if (body) return body;
    const signers = txSigners(ethers, tx);
    if (signers.length !== 1 || signers[0] !== e.ownerHex41) return `expected exactly one signature by A, found ${signers.length} [${signers.join(', ')}]`;
    return null;
  };
  return {
    async [PERMISSION_UPDATE](op, tx) {
      const e = op.expected ?? {};
      const body = verifyPermissionUpdateTransaction(tx, { txID: op.txID, ownerHex41: e.ownerHex41 });
      if (body) return body;
      const result = verifyPermissionUpdateResult({ before: e.before, account: await chain.getAccount(e.ownerHex41), signerHex41: e.signerHex41 });
      const business = result.ok ? result.after.actives.find((p) => p.id === result.permissionId) : null;
      return {
        mismatch: result.ok ? null : result.problems.join('; '),
        permissionId: result.permissionId,
        expectedPermissionId: e.expectedPermissionId ?? null,
        permissionSummary: business ? businessPermissionSummary(business) : null,
      };
    },
    async [NATIVE_TRANSFER](op, tx, info) {
      const e = op.expected ?? {};
      return verifyNativeTransferTransaction(ethers, tx, info, {
        txID: op.txID, ownerHex41: e.ownerHex41, tokenHex41: e.tokenHex41, toHex41: e.toHex41,
        amount: BigInt(e.amount), permissionId: e.permissionId, feeLimit: e.feeLimit,
      });
    },
    [WALLET_TRANSFER]: ownerSignedTransfer,
    [SERVER_TRANSFER]: ownerSignedTransfer,
  };
}

/**
 * @param {object} deps
 * @param {ReturnType<import('./chain.mjs').createChain>} deps.chain
 * @param {ReturnType<import('./resource-sponsor-store.mjs').openSponsorStore>} deps.store
 * @param {ReturnType<import('./resource-sponsor-service.mjs').createResourceSponsor>} deps.resourceSponsor
 * @param {{ hex41: string, base58: string }} deps.provider  R (relayer / resource provider)
 * @param {{ hex41: string, base58: string, decimals: number, symbol?: string }} deps.usdt
 * @param {(text: string, label: string) => { hex41: string, base58: string }} deps.toAddress  throws on a bad address
 * @param {(ownerHex41: string) => Promise<bigint>} deps.readTokenBalance
 * @param {() => Promise<number>} [deps.readTokenDecimals]  the token contract's decimals(); must equal usdt.decimals
 * @param {() => Promise<number>} [deps.assertNetwork]  the server's own node check (genesis → chain id); throws if not chainId
 */
export function createNativePermissionService({
  chain,
  store,
  resourceSponsor,
  provider,
  usdt,
  ethers,
  toAddress,
  readTokenBalance,
  readTokenDecimals = async () => usdt.decimals,
  assertNetwork = async () => config.chainId,
  virtualAddresses = VIRTUAL_DEPOSIT_ADDRESSES,
  config = {},
  nowMs = () => Date.now(),
  log = () => {},
}) {
  const chainId = config.chainId;
  const feeLimit = Number(config.feeLimit ?? 100_000_000);
  const windowMs = Number(config.windowMs ?? 10 * 60 * 1000);
  const bandwidthMode = config.bandwidthMode;
  const energyMarginBps = Number(config.energyMarginBps ?? 2000);
  const bandwidthMarginBps = Number(config.bandwidthMarginBps ?? 1000);
  /**
   * USDT transfers: the probe and the final build differ only in ref block / timestamps, whose encoded widths are
   * fixed, so the probe's size is the signed size; the allowance only absorbs a varint width change. Post-sign
   * re-checks the exact signed size before any broadcast.
   */
  const transferBandwidthMarginPoints = BigInt(config.transferBandwidthMarginPoints ?? 3);
  const transferBandwidthNeed = (estimatePoints) => (BigInt(estimatePoints) + transferBandwidthMarginPoints).toString();
  const broadcastEnabled = config.broadcastEnabled === true;
  const expiryGraceMs = Number(config.expiryGraceMs ?? 60_000);
  const broadcastSafetyMs = Number(config.broadcastSafetyMs ?? 15_000);
  const reuseMinMs = Number(config.reuseMinMs ?? 30_000);
  const originEnergyMarginBps = Number(config.originEnergyMarginBps ?? 10_000);
  const tokenText = (units) => `${ethers.formatUnits(units, usdt.decimals).replace(/\.0$/, '')} ${usdt.symbol ?? 'USDT'}`;
  const base58 = (hex41) => toAddress(hex41, 'address').base58;
  /** B as it will be paid on chain on this service's network; `virtualBase58` when B was entered as a virtual deposit. */
  const resolveRecipient = (raw) => {
    const entered = toAddress(raw, 'B');
    const receiver = virtualReceiverOf(entered.hex41, { table: virtualAddresses, chainId });
    return receiver ? { ...toAddress(receiver.hex41, 'B'), virtualBase58: entered.base58 } : entered;
  };
  const virtualNote = (task) => (task.details?.virtualRecipientBase58 ? `（由虚拟收款地址 ${task.details.virtualRecipientBase58} 解析）` : '');
  const withVirtualDetail = (recipient) => (recipient.virtualBase58 ? { virtualRecipientBase58: recipient.virtualBase58 } : {});

  /**
   * A's share of the USDT call's (margined) energy, from the contract's sharing terms and the origin's energy left now.
   * Run before building, on resume and again after signing; any unreadable term means A's share is the whole budget.
   */
  async function energyBudget(totalNeedPoints, callerHex41) {
    let terms = null;
    let originAvailable = null;
    let readError = null;
    try {
      terms = contractEnergyTerms(await chain.http('wallet/getcontract', { value: usdt.hex41, visible: false }), usdt.hex41);
      if (terms && terms.originHex41 !== callerHex41) {
        originAvailable = originEnergyAvailable(await chain.http('wallet/getaccountresource', { address: terms.originHex41, visible: false }));
      }
    } catch (e) {
      terms = null;
      readError = e?.message ?? String(e);
    }
    const share = callerEnergyShare({ totalPoints: totalNeedPoints, callerHex41, terms, originAvailablePoints: originAvailable, originMarginBps: originEnergyMarginBps });
    const budget = {
      totalNeedPoints: String(totalNeedPoints),
      callerNeedPoints: share.callerPoints.toString(),
      originCoveredPoints: share.originPoints.toString(),
      userPercent: terms?.userPercent ?? null,
      originEnergyLimit: terms ? terms.originEnergyLimit.toString() : null,
      originAvailablePoints: originAvailable === null ? null : originAvailable.toString(),
      originMarginBps: originEnergyMarginBps,
      conservative: share.conservative,
      reason: readError ?? share.reason,
      at: new Date(nowMs()).toISOString(),
    };
    if (budget.conservative) log({ event: 'energy-budget-conservative', reason: budget.reason });
    return budget;
  }

  const requireRequestId = (b) => {
    const requestId = String(b?.requestId ?? '');
    if (!NATIVE_REQUEST_ID.test(requestId)) throw Error('requestId must be 8-100 characters [A-Za-z0-9_-]');
    return requestId;
  };
  const requireBroadcast = () => {
    if (!broadcastEnabled) throw Error('the server was started without --enable-broadcast; nothing is sent');
  };

  async function readOwnerAccount(ownerHex41) {
    const account = await chain.getAccount(ownerHex41);
    if (!isAccountPresent(account)) throw Error('A 尚未在链上激活（getaccount 为空）：资产账户必须已存在');
    return account;
  }

  async function chainFees() {
    const [updateFeeSun, multiSignFeeSun] = await Promise.all([
      chain.chainParameter('getUpdateAccountPermissionFee'),
      chain.chainParameter('getMultiSignFee'),
    ]);
    if (updateFeeSun == null || multiSignFeeSun == null) throw Error('chain parameters getUpdateAccountPermissionFee / getMultiSignFee unavailable');
    return { updateFeeSun: BigInt(updateFeeSun), multiSignFeeSun: BigInt(multiSignFeeSun) };
  }

  const lastOwnerOperation = (sponsorId) => store.listOperations(sponsorId)
    .filter((o) => SIGNED_KINDS.includes(o.kind) && o.txID && o.broadcastState !== 'PREPARED').at(-1) ?? null;

  function nextFor(task) {
    const op = task?.currentOperationId ? store.getOperation(task.currentOperationId) : null;
    if (!op || !SIGNED_KINDS.includes(op.kind) || !OPEN_WALLET_STATES.includes(op.broadcastState)) return null;
    const e = op.expected;
    if (op.kind === SERVER_TRANSFER) {
      return {
        operationId: op.operationId,
        kind: op.kind,
        permissionId: OWNER_PERMISSION_ID,
        signedRecorded: op.broadcastState === 'SIGNED',
        expirationMs: op.expirationMs,
        transfer: {
          from: task.ownerBase58, to: base58(e.toHex41), token: usdt.symbol ?? 'USDT', tokenAddress: usdt.base58,
          amount: e.amount, amountText: tokenText(BigInt(e.amount)), virtualTo: task.details?.virtualRecipientBase58 ?? null,
        },
        display: `从 A ${task.ownerBase58} 转出 ${tokenText(BigInt(e.amount))} 给 B ${base58(e.toHex41)}${virtualNote(task)}`,
        signerNote: '由本地服务用 A 的密钥签名（默认 owner 权限），只签已批准计划对应的这笔交易；R 不附加签名。',
      };
    }
    if (op.kind === WALLET_TRANSFER) {
      return {
        operationId: op.operationId,
        kind: op.kind,
        tx: op.unsignedTx,
        permissionId: OWNER_PERMISSION_ID,
        signedRecorded: op.broadcastState === 'SIGNED',
        expirationMs: op.expirationMs,
        callerMustBe: task.ownerBase58,
        transfer: {
          from: task.ownerBase58, to: base58(e.toHex41), token: usdt.symbol ?? 'USDT', tokenAddress: usdt.base58,
          amount: e.amount, amountText: tokenText(BigInt(e.amount)), virtualTo: task.details?.virtualRecipientBase58 ?? null,
        },
        display: `从 A ${task.ownerBase58} 转出 ${tokenText(BigInt(e.amount))} 给 B ${base58(e.toHex41)}${virtualNote(task)}`,
        signerNote: '由 A 自己的密钥在 TronLink 中签名（默认 owner 权限）；R 只提交 A 已签好的交易，不附加签名。',
      };
    }
    if (op.kind === PERMISSION_UPDATE) {
      return {
        operationId: op.operationId,
        kind: op.kind,
        tx: op.unsignedTx,
        permissionId: OWNER_PERMISSION_ID,
        signedRecorded: op.broadcastState === 'SIGNED',
        expirationMs: op.expirationMs,
        callerMustBe: task.ownerBase58,
        expectedPermissionId: e.expectedPermissionId,
        display: `A ${task.ownerBase58} 的 AccountPermissionUpdate：保留 owner 与现有 ${e.before.actives.length} 个 active 权限不变，`
          + `追加 active「${BUSINESS_PERMISSION_NAME}」（K ${base58(e.signerHex41)} 权重 1，门槛 1，仅 TriggerSmartContract）；`
          + `链上将从 A 扣固定费 ${e.requiredSun} sun`,
        signerNote: '由 A 的 owner 密钥在 TronLink 中签名（权限 0）；R 不附加签名。',
      };
    }
    return {
      operationId: op.operationId,
      kind: op.kind,
      tx: op.unsignedTx,
      permissionId: e.permissionId,
      signedRecorded: op.broadcastState === 'SIGNED',
      expirationMs: op.expirationMs,
      callerMustBe: base58(e.signerHex41),
      transfer: {
        from: task.ownerBase58, to: base58(e.toHex41), token: usdt.symbol ?? 'USDT', tokenAddress: usdt.base58,
        amount: e.amount, amountText: tokenText(BigInt(e.amount)), virtualTo: task.details?.virtualRecipientBase58 ?? null,
      },
      display: `从 A ${task.ownerBase58} 转出 ${tokenText(BigInt(e.amount))}，收款人 B ${base58(e.toHex41)}${virtualNote(task)}，使用 ${BUSINESS_PERMISSION_NAME} 权限（Permission_id ${e.permissionId}）`,
      signerNote: '由 K 在 TronLink 中签名；资产从 A 转出，A 无需在线；R 只负责资源与广播，不附加签名。',
    };
  }

  /** What the wallet-transfer page shows: wallet signature, submitted, success, failed on chain, unconfirmed, expired. */
  function transferProgress(task) {
    if (!task || !TRANSFER_KIND[task.mode]) return null;
    const ops = store.listOperations(task.sponsorId).filter((o) => o.kind === TRANSFER_KIND[task.mode]);
    const current = ops.find((o) => o.operationId === task.currentOperationId) ?? ops.at(-1) ?? null;
    const state = (code, label) => ({ code, label, txID: current?.txID ?? null });
    switch (task.approvalState) {
      case 'SUCCESS': return state('SUCCESS', '转账成功');
      case 'CANCELLED': return state('CANCELLED', '已取消');
      case 'FAILED':
        if (current?.chainState === 'FAILED') return state('EXECUTION_FAILED', '执行失败');
        if (current?.chainState === 'SUCCESS') return state('MISMATCH', '已上链，但与计划核对不一致（需人工核对）');
        return state('FAILED', '未完成');
      case 'UNKNOWN': return state('UNCONFIRMED', '结果待核对');
      case 'PENDING': return state('SUBMITTED', '已提交，等待确认');
      case 'EXPIRED': return state('EXPIRED', '已过期');
      case 'WAITING_SIGNATURE':
        if (current?.broadcastState === 'SIGNED') return state('SIGNED', '已签名，待提交');
        return state('WAITING_SIGNATURE', task.mode === SERVER_OWNER_USDT_TRANSFER ? '等待本地签名' : '等待钱包签名');
      default: return state('PREPARING', '准备中');
    }
  }

  /** Reclaim as the chain confirmed it: a reservation is RECLAIMED only after its undelegate landed (or none is left on chain). */
  function reclaimProgress(v) {
    if (!v) return null;
    const delegated = v.reservations.filter((r) => BigInt(r.delegatedSun ?? 0) > 0n);
    const final = ['SUCCESS', 'FAILED', 'CANCELLED'].includes(v.approvalState);
    if (!delegated.length) return { code: 'NONE', label: final ? '本任务没有委托，无需回收' : '本任务尚无委托' };
    const sum = (key) => delegated.reduce((s, r) => s + BigInt(r[key] ?? 0), 0n).toString();
    const out = {
      delegatedSun: sum('delegatedSun'),
      reclaimedSun: sum('reclaimedSun'),
      undelegates: v.operations.filter((o) => o.kind === 'UNDELEGATE').map((o) => ({ resource: o.resource, txID: o.txID, broadcastState: o.broadcastState, chainState: o.chainState })),
    };
    if (!final) return { code: 'HELD', label: '委托由本任务持有，任务结束后回收', ...out };
    if (delegated.every((r) => r.state === 'RECLAIMED')) return { code: 'RECLAIMED', label: '委托已回收（链上已确认）', ...out };
    return { code: 'PENDING', label: '委托回收尚未在链上确认', ...out };
  }

  function view(sponsorId, extra = {}) {
    const task = store.getTask(sponsorId);
    const base = resourceSponsor.taskView(sponsorId);
    return { ...base, next: nextFor(task), transferStatus: transferProgress(task), reclaimStatus: reclaimProgress(base), ...extra };
  }

  async function reclaimQuietly(sponsorId) {
    try {
      return await resourceSponsor.reclaimTask(sponsorId, { wait: false });
    } catch (e) {
      log({ event: 'native-reclaim-error', sponsorId, error: e?.message ?? String(e) });
      return { reclaimed: false, error: e?.message ?? String(e) };
    }
  }

  /** Common answer for a not-ready sponsor gate (account activation / TRX funding / resources). */
  function gateView(sponsorId, gate, label) {
    if (gate.waitingCapacity) return view(sponsorId, { waitingCapacity: true, shortfall: gate.shortfall, message: gate.message });
    if (gate.fundingCapped) return view(sponsorId, { fundingCapped: true, message: gate.message });
    if (gate.selfFunded) {
      const why = store.getTask(sponsorId)?.details?.selfSponsored ? 'A 与 R 是同一地址，不能给自己转 TRX' : '本任务未启用服务方赞助';
      return view(sponsorId, {
        waitingFunds: true,
        message: `${why}：A 的余额 ${gate.balanceSun} sun 低于${label}所需 ${gate.requiredSun} sun；请先给 A 补充 TRX 再点同一按钮`,
      });
    }
    if (gate.failed) {
      return view(sponsorId, { needNewRequest: true, message: `${label}未成功${gate.txID ? `（txID ${gate.txID}）` : ''}${gate.error ? `：${gate.error}` : ''}` });
    }
    return view(sponsorId, {
      pending: gate.pending,
      message: gate.message ?? `${label}结果确认中（按原 txID 查链，不会重复发送）；稍后再点同一按钮继续`,
    });
  }

  /**
   * A copy of the transfer signed earlier may still land until its expiration (+ grace) passes: never build a second
   * transfer while that is possible. A signed copy found on chain is adopted (resolved by its txID) instead.
   */
  async function signedCopiesBlocking(sponsorId) {
    const blocking = [];
    for (const op of store.listOperations(sponsorId).filter((o) => TRANSFER_KINDS.includes(o.kind) && o.signedTx && !chainFinal(o))) {
      if (SENT.includes(op.broadcastState)) {
        blocking.push(op);
        continue;
      }
      const s = await chain.chainStatus(op.txID);
      if (s.status === 'SUCCESS' || s.status === 'FAILED' || s.status === 'PENDING') {
        store.updateTask(sponsorId, { approvalState: 'UNKNOWN' }, { fromApproval: ['EXPIRED', 'PREPARING', 'WAITING_SIGNATURE', 'STEP_DONE'] });
        store.updateOperation(op.operationId, { broadcastState: 'SUBMITTED' }, { fromBroadcast: ['SIGNED', 'EXPIRED', 'CANCELLED'] });
        await resourceSponsor.resolveOperation(op.operationId);
        log({ event: 'native-signed-copy-landed', sponsorId, txID: op.txID, status: s.status });
        blocking.push(store.getOperation(op.operationId));
        continue;
      }
      if (!(op.expirationMs != null && nowMs() > op.expirationMs + expiryGraceMs)) blocking.push(op);
    }
    return blocking;
  }

  // ------------------------------------------------------------------ status

  async function status(b) {
    const owner = toAddress(b?.owner, 'A');
    const signer = b?.signer ? toAddress(b.signer, 'K') : null;
    const account = await chain.getAccount(owner.hex41);
    const out = {
      network: 'Nile',
      chainId,
      owner: owner.base58,
      signer: signer?.base58 ?? null,
      relayer: provider.base58,
      selfSponsored: owner.hex41 === provider.hex41,
      sponsorEnabled: resourceSponsor.enabled,
      token: { symbol: usdt.symbol ?? 'USDT', address: usdt.base58, decimals: usdt.decimals },
      activated: isAccountPresent(account),
      note: '链上无法把 TriggerSmartContract 限定到 USDT / 收款人 / 金额：K 可以为 A 签任何合约调用。本服务只构建并广播已核对的那一笔转账，每笔仍需 K 在钱包中确认。',
    };
    if (!out.activated) return out;
    out.trxBalanceSun = String(account.balance ?? 0);
    out.usdtBalance = tokenText(await readTokenBalance(owner.hex41));
    const snapshot = accountPermissionSnapshot(account, owner.hex41);
    out.permissions = {
      owner: { threshold: snapshot.owner.threshold, keys: snapshot.owner.keys.map((k) => ({ address: base58(k.hex41), weight: k.weight })) },
      actives: snapshot.actives.map((p) => ({ id: p.id, name: p.name, threshold: p.threshold, keys: p.keys.map((k) => ({ address: base58(k.hex41), weight: k.weight })) })),
    };
    if (signer) {
      const found = findBusinessPermission(snapshot, signer.hex41);
      out.business = {
        status: found.status,
        permissionId: found.permissionId ?? null,
        diff: found.diff,
        summary: found.status === 'MATCH' ? businessPermissionSummary(found.permission) : null,
      };
      if (found.status === 'MISSING') {
        const plan = buildBusinessPermissionPlan({ account, accountHex41: owner.hex41, signerHex41: signer.hex41 });
        out.business.plan = plan.action === 'ADD'
          ? { action: 'ADD', expectedPermissionId: plan.expectedPermissionId, ownerSignaturesNeeded: plan.ownerSignaturesNeeded }
          : { action: plan.action, reason: plan.reason ?? null };
        const fees = await chainFees();
        out.fees = { updateAccountPermissionFeeSun: fees.updateFeeSun.toString(), multiSignFeeSun: fees.multiSignFeeSun.toString() };
      }
    }
    return out;
  }

  // ------------------------------------------------------------------ wallet transfer: network, decimals, status

  /** The network TronLink reports must be this service's, and the server re-checks its own node (genesis → chain id). */
  async function requireNetwork(clientChainId) {
    const reported = Number(clientChainId);
    if (!Number.isSafeInteger(reported) || reported !== chainId) {
      throw Error(`TronLink 报告的网络 chainId ${clientChainId ?? '缺失'} 不是本服务的 ${chainId}（Nile）；请在 TronLink 中切换到 Nile`);
    }
    const own = Number(await assertNetwork());
    if (own !== chainId) throw Error(`服务端节点的 chainId ${own} 不是 ${chainId}；拒绝处理`);
  }

  let decimalsConfirmed = false;
  /** Amounts are converted with the token's decimals() read from the chain once, never assumed. */
  async function requireTokenDecimals() {
    if (decimalsConfirmed) return;
    const onChain = Number(await readTokenDecimals());
    if (onChain !== usdt.decimals) throw Error(`链上 ${usdt.symbol ?? 'USDT'} decimals() = ${onChain}，与配置的 ${usdt.decimals} 不一致；拒绝换算金额`);
    decimalsConfirmed = true;
  }

  const plainWalletText = (problems) => problems.map((p) => `A 不是普通单签钱包（${p}）；本入口不支持原生多签或 owner 已更换的账户`);

  async function walletStatus(b) {
    const owner = toAddress(b?.owner, 'A');
    await requireNetwork(b?.chainId);
    await requireTokenDecimals();
    const account = await chain.getAccount(owner.hex41);
    const out = {
      network: 'Nile',
      chainId,
      networkVerified: true,
      owner: owner.base58,
      relayer: provider.base58,
      sponsorEnabled: resourceSponsor.enabled,
      selfSponsored: owner.hex41 === provider.hex41,
      bandwidthMode,
      token: { symbol: usdt.symbol ?? 'USDT', address: usdt.base58, decimals: usdt.decimals },
      activated: isAccountPresent(account),
    };
    if (!out.activated) return { ...out, plainWallet: { ok: false, problems: ['A 尚未在链上激活'] } };
    const units = await readTokenBalance(owner.hex41);
    const problems = plainWalletText(plainWalletProblems(account, owner.hex41));
    return {
      ...out,
      trxBalanceSun: String(account.balance ?? 0),
      usdtBalanceUnits: units.toString(),
      usdtBalance: tokenText(units),
      plainWallet: { ok: problems.length === 0, problems },
    };
  }

  // ------------------------------------------------------------------ setup: add the business permission

  async function prepareSetupStep(task) {
    const sponsorId = task.sponsorId;
    const reopen = ['PREPARING', 'STEP_DONE', 'EXPIRED', 'WAITING_SIGNATURE'];
    const signerHex41 = task.details.signerHex41;
    store.updateTask(sponsorId, { approvalState: 'PREPARING', currentStep: PERMISSION_UPDATE }, { fromApproval: reopen });

    let plan = buildBusinessPermissionPlan({ account: await readOwnerAccount(task.ownerHex41), accountHex41: task.ownerHex41, signerHex41 });
    if (plan.action === 'REUSE') {
      store.updateTask(sponsorId, { approvalState: 'SUCCESS', currentOperationId: null }, { fromApproval: reopen });
      resourceSponsor.refreshTask(sponsorId);
      const reclaim = await reclaimQuietly(sponsorId);
      return view(sponsorId, { done: true, reused: true, permissionId: plan.permissionId, reclaim, message: `A 已有完全一致的 ${BUSINESS_PERMISSION_NAME} 权限（Permission_id ${plan.permissionId}），无需更新` });
    }
    if (plan.action !== 'ADD') {
      const error = plan.action === 'CONFLICT' ? `已存在同名但配置不同的 ${BUSINESS_PERMISSION_NAME} 权限：${plan.diff.join('；')}` : plan.reason;
      store.updateTask(sponsorId, { approvalState: 'FAILED', currentOperationId: null, error }, { fromApproval: reopen });
      resourceSponsor.refreshTask(sponsorId);
      return view(sponsorId, { conflict: plan.action === 'CONFLICT', refused: plan.action === 'REFUSED', diff: plan.diff ?? null, message: `未构建权限更新：${error}` });
    }
    if (plan.ownerSignaturesNeeded !== 1) {
      const error = `A 的 owner 门槛 ${plan.snapshot.owner.threshold} 需要 ${plan.ownerSignaturesNeeded} 把密钥共同签名；本页只支持一把 owner 密钥在 TronLink 中签名`;
      store.updateTask(sponsorId, { approvalState: 'FAILED', currentOperationId: null, error }, { fromApproval: reopen });
      resourceSponsor.refreshTask(sponsorId);
      return view(sponsorId, { refused: true, message: error });
    }

    if (task.sponsored) {
      const gate = await resourceSponsor.ensureOwnerAccount(store.getTask(sponsorId));
      if (!gate.ready) return gateView(sponsorId, gate, '激活 A');
    }
    const fees = await chainFees();
    const requiredSun = permissionUpdateFeeSun({ ...fees, signatureCount: plan.ownerSignaturesNeeded });
    const funded = await resourceSponsor.ensureOwnerTrx(store.getTask(sponsorId), {
      requiredSun, maxTotalSun: fees.updateFeeSun + fees.multiSignFeeSun, phase: 'permission-fee:pre-sign',
    });
    if (!funded.ready) return gateView(sponsorId, funded, '权限更新固定费');

    // Probe for the size, then resources (bandwidth only: the update burns no energy, its fixed fee is the TRX above).
    const probe = await chain.buildPermissionUpdate(plan.body, windowMs);
    const bandwidthEstimatePoints = resourceSponsor.bandwidthPointsForTx(probe, { signed: false });
    const needs = {
      energyNeedPoints: '0',
      bandwidthEstimatePoints: bandwidthEstimatePoints.toString(),
      bandwidthNeedPoints: pointsWithMargin(bandwidthEstimatePoints, bandwidthMarginBps).toString(),
    };
    const ensured = await resourceSponsor.ensureResources(store.getTask(sponsorId), { ...needs, phase: 'permission-update:pre-sign' });
    if (!ensured.ready) return gateView(sponsorId, ensured, '资源委托');

    // Re-read A right before the final build: anything that changed meanwhile is part of the new plan, not overwritten.
    plan = buildBusinessPermissionPlan({ account: await readOwnerAccount(task.ownerHex41), accountHex41: task.ownerHex41, signerHex41 });
    if (plan.action !== 'ADD') return prepareSetupStep(store.getTask(sponsorId));
    const tx = await chain.buildPermissionUpdate(plan.body, windowMs);
    const problems = checkPermissionUpdateTx(ethers, tx, { plan, nowMs: nowMs(), windowMs });
    if (problems.length) throw Error('built permission update failed checks: ' + problems.join('; '));
    resourceSponsor.saveOwnerOperation(store.getTask(sponsorId), {
      kind: PERMISSION_UPDATE,
      step: PERMISSION_UPDATE,
      expected: {
        ownerHex41: task.ownerHex41,
        signerHex41,
        before: plan.snapshot,
        fingerprint: plan.fingerprint,
        expectedPermissionId: plan.expectedPermissionId,
        updateFeeSun: fees.updateFeeSun.toString(),
        multiSignFeeSun: fees.multiSignFeeSun.toString(),
        signatureCount: plan.ownerSignaturesNeeded,
        requiredSun: requiredSun.toString(),
        ...needs,
      },
      tx,
    });
    log({ event: 'native-plan', step: PERMISSION_UPDATE, sponsorId, txID: tx.txID });
    return view(sponsorId);
  }

  async function setupPrepare(b) {
    const requestId = requireRequestId(b);
    const owner = toAddress(b?.owner, 'A');
    const signer = toAddress(b?.signer, 'K');
    if (signer.hex41 === owner.hex41) throw Error('K 必须是与 A 不同的地址');
    const existing = store.getTaskByRequest(requestId);
    if (existing) {
      if (existing.mode !== NATIVE_PERMISSION_SETUP || existing.ownerHex41 !== owner.hex41 || existing.details?.signerHex41 !== signer.hex41) {
        throw Error('requestId 已用于另一笔请求');
      }
      return resumeTask(existing);
    }
    const plan = buildBusinessPermissionPlan({ account: await readOwnerAccount(owner.hex41), accountHex41: owner.hex41, signerHex41: signer.hex41 });
    if (plan.action === 'REUSE') {
      return {
        done: true, reused: true, permissionId: plan.permissionId, stage: 'COMPLETED',
        summary: businessPermissionSummary(plan.snapshot.actives.find((p) => p.id === plan.permissionId)),
        message: `A 已有完全一致的 ${BUSINESS_PERMISSION_NAME} 权限（Permission_id ${plan.permissionId}），无需更新，未创建任务`,
      };
    }
    if (plan.action === 'CONFLICT') {
      return { conflict: true, permissionId: plan.permissionId, diff: plan.diff, message: `A 已有同名但配置不同的 ${BUSINESS_PERMISSION_NAME} 权限，未构建更新：${plan.diff.join('；')}` };
    }
    if (plan.action === 'REFUSED') return { refused: true, message: `未构建权限更新：${plan.reason}` };
    const selfSponsored = owner.hex41 === provider.hex41;
    const created = store.createTask({
      requestId, chainId, providerHex41: provider.hex41, ownerHex41: owner.hex41, ownerBase58: owner.base58,
      accountHex41: signer.hex41, tokenHex41: usdt.hex41, mode: NATIVE_PERMISSION_SETUP,
      sponsored: resourceSponsor.enabled && !selfSponsored, bandwidthMode,
      details: { selfSponsored, signerHex41: signer.hex41, signerBase58: signer.base58, expectedPermissionId: plan.expectedPermissionId, planFingerprint: plan.fingerprint },
    });
    if (created.conflict) {
      const open = created.conflict;
      // Same A + same K setup is the same intent (a reloaded page loses its requestId); a transfer never is.
      if (open.mode === NATIVE_PERMISSION_SETUP && open.ownerHex41 === owner.hex41 && open.details?.signerHex41 === signer.hex41) {
        return { ...(await resumeTask(open)), resumedSponsorId: open.sponsorId };
      }
      return { conflict: resourceSponsor.taskView(open.sponsorId), message: `A 已有未完成的任务 ${open.sponsorId}（${open.mode} / ${open.approvalState}）；同一 A 的任务逐个进行` };
    }
    return prepareSetupStep(created.task);
  }

  async function setupBroadcast(b) {
    requireBroadcast();
    const { task, op, idempotent } = await loadSigningOperation(b, PERMISSION_UPDATE);
    if (idempotent) return idempotent;
    const e = op.expected;
    let signedOp = op;
    if (op.broadcastState === 'PREPARED') {
      const signed = takeWalletSignature(op, b?.signed);
      const tally = tallyAgainstPermission(ethers, signed, e.before.owner);
      if (!tally.enough) throw Error(`签名未达到 A 的 owner 门槛：${tally.problems.join('; ') || `权重 ${tally.weight} < ${e.before.owner.threshold}`}；未保存、未广播`);
      const weight = signWeightProblems(await chain.signWeight(signed), { permissionId: OWNER_PERMISSION_ID, signers: tally.signers });
      if (weight.length) throw Error(`getsignweight 未通过：${weight.join('; ')}；未保存、未广播`);
      signedOp = resourceSponsor.recordSignedOwnerOperation(op.operationId, signed);
    }
    const plan = buildBusinessPermissionPlan({ account: await readOwnerAccount(task.ownerHex41), accountHex41: task.ownerHex41, signerHex41: e.signerHex41 });
    if (plan.fingerprint !== e.fingerprint) {
      resourceSponsor.expireOwnerOperation(op.operationId, 'A 的权限在签名后发生变化');
      return view(task.sponsorId, { needResign: true, message: 'A 的权限在签名后已变化，未广播；请重新准备（会按最新权限重新构建）' });
    }
    if (expiresSoon(signedOp)) return expireForResign(task, op, '权限更新已接近过期，未广播；请重新准备并签名');
    const fees = { updateFeeSun: BigInt(e.updateFeeSun), multiSignFeeSun: BigInt(e.multiSignFeeSun) };
    const requiredSun = permissionUpdateFeeSun({ ...fees, signatureCount: signedOp.signedTx.signature.length });
    const funded = await resourceSponsor.ensureOwnerTrx(store.getTask(task.sponsorId), {
      requiredSun, maxTotalSun: fees.updateFeeSun + fees.multiSignFeeSun, phase: 'permission-fee:post-sign',
    });
    if (!funded.ready) return { ...gateView(task.sponsorId, funded, '权限更新固定费'), signatureKept: true };
    const ensured = await resourceSponsor.ensureResources(store.getTask(task.sponsorId), {
      energyNeedPoints: '0',
      bandwidthNeedPoints: resourceSponsor.bandwidthPointsForTx(signedOp.signedTx, { signed: true }).toString(),
      phase: 'permission-update:post-sign',
    });
    if (!ensured.ready) return { ...gateView(task.sponsorId, ensured, '资源委托'), signatureKept: true };
    if (expiresSoon(signedOp)) return expireForResign(task, op, '等待费用或资源期间权限更新已过期，未广播；请重新签名');
    return broadcastAndSettle(task, op);
  }

  // ------------------------------------------------------------------ transfer under the business permission

  async function liveBusinessPermission(ownerHex41, signerHex41) {
    const account = await readOwnerAccount(ownerHex41);
    const found = findBusinessPermission(accountPermissionSnapshot(account, ownerHex41), signerHex41);
    if (found.status !== 'MATCH') {
      return { problems: found.status === 'CONFLICT' ? found.diff : [`A 没有 K 的 ${BUSINESS_PERMISSION_NAME} 权限，请先完成权限设置`] };
    }
    const problems = businessPermissionProblems(account, ownerHex41, { permissionId: found.permissionId, signerHex41 });
    return { problems, permissionId: found.permissionId, summary: businessPermissionSummary(found.permission), account };
  }

  /** Who may sign the transfer, read live: A itself under owner (wallet / server mode) or K under the business permission. */
  async function liveSigner(mode, ownerHex41, signerHex41) {
    if (!OWNER_SIGNED_MODES.includes(mode)) return liveBusinessPermission(ownerHex41, signerHex41);
    const account = await readOwnerAccount(ownerHex41);
    return { problems: plainWalletText(plainWalletProblems(account, ownerHex41)), permissionId: OWNER_PERMISSION_ID, summary: null, account };
  }
  const signerLabel = (mode) => (OWNER_SIGNED_MODES.includes(mode) ? 'A 的 owner 权限' : `${BUSINESS_PERMISSION_NAME} 权限`);

  async function prepareTransferStep(task) {
    const sponsorId = task.sponsorId;
    const d = task.details;
    const amount = BigInt(d.amount);
    const reopen = ['PREPARING', 'STEP_DONE', 'EXPIRED', 'WAITING_SIGNATURE'];

    const blocking = await signedCopiesBlocking(sponsorId);
    if (blocking.some(chainFinal)) return taskStatusInner(sponsorId);
    if (blocking.length) {
      const o = blocking[0];
      return view(sponsorId, {
        waitingOldTx: true,
        message: `已签名的转账 ${o.txID} 在过期（${new Date(Number(o.expirationMs)).toISOString()}）+ ${Math.round(expiryGraceMs / 1000)} 秒前仍可能上链；`
          + '确认它未上链之前不会构建新的转账，请稍后再点同一按钮',
      });
    }
    const kind = TRANSFER_KIND[task.mode];
    const ownerSigned = OWNER_SIGNED_MODES.includes(task.mode);
    store.updateTask(sponsorId, { approvalState: 'PREPARING', currentStep: kind }, { fromApproval: reopen });

    const live = await liveSigner(task.mode, task.ownerHex41, d.signerHex41);
    if (live.problems.length || live.permissionId !== d.permissionId) {
      const error = `${signerLabel(task.mode)}已变化（记录 Permission_id ${d.permissionId}，链上 ${live.permissionId ?? '无'}）：${live.problems.join('；')}`;
      store.updateTask(sponsorId, { approvalState: 'FAILED', currentOperationId: null, error }, { fromApproval: reopen });
      resourceSponsor.refreshTask(sponsorId);
      return view(sponsorId, { needNewRequest: true, message: `未构建转账：${error}` });
    }
    const balance = await readTokenBalance(task.ownerHex41);
    if (balance < amount) throw Error(`A 的 USDT 余额 ${tokenText(balance)} 不足 ${tokenText(amount)}；未构建转账`);

    if (task.sponsored) {
      const gate = await resourceSponsor.ensureOwnerAccount(store.getTask(sponsorId));
      if (!gate.ready) return gateView(sponsorId, gate, '激活 A');
    }
    const data = usdtTransferCalldata({ toHex41: d.recipientHex41, amount });
    const energy = await resourceSponsor.estimateApproveEnergy({ ownerHex41: task.ownerHex41, tokenHex41: usdt.hex41, data });
    const probe = await chain.buildTrigger({ ownerHex41: task.ownerHex41, targetHex41: usdt.hex41, data, feeLimit, permissionId: d.permissionId, windowMs });
    const bandwidthEstimatePoints = resourceSponsor.bandwidthPointsForTx(probe, { signed: false });
    const energyTotalNeedPoints = pointsWithMargin(energy.points, energyMarginBps).toString();
    const energySplit = await energyBudget(energyTotalNeedPoints, task.ownerHex41);
    const needs = {
      energyEstimatePoints: energy.points.toString(),
      energySource: energy.source,
      energyTotalNeedPoints,
      energyNeedPoints: energySplit.callerNeedPoints,
      energySplit,
      bandwidthEstimatePoints: bandwidthEstimatePoints.toString(),
      bandwidthNeedPoints: transferBandwidthNeed(bandwidthEstimatePoints),
    };
    const ensured = await resourceSponsor.ensureResources(store.getTask(sponsorId), { ...needs, phase: `${PHASE[task.mode]}:pre-sign` });
    if (!ensured.ready) return gateView(sponsorId, ensured, '资源委托');

    const tx = await chain.buildTrigger({ ownerHex41: task.ownerHex41, targetHex41: usdt.hex41, data, feeLimit, permissionId: d.permissionId, windowMs });
    const expected = {
      ownerHex41: task.ownerHex41, signerHex41: d.signerHex41, toHex41: d.recipientHex41, tokenHex41: usdt.hex41,
      amount: amount.toString(), permissionId: d.permissionId, ownerSigned, feeLimit,
    };
    const problems = checkNativeTransferTx(ethers, tx, { ...expected, nowMs: nowMs(), windowMs });
    if (problems.length) throw Error('built transfer failed checks: ' + problems.join('; '));
    resourceSponsor.saveOwnerOperation(store.getTask(sponsorId), {
      kind,
      step: kind,
      expected: { ...expected, permissionSummary: live.summary, signatureCount: 1, ...needs },
      tx,
    });
    log({ event: 'native-plan', step: kind, sponsorId, txID: tx.txID });
    return view(sponsorId);
  }

  async function transferPrepare(b) {
    const requestId = requireRequestId(b);
    const owner = toAddress(b?.owner, 'A');
    const signer = toAddress(b?.signer, 'K');
    const recipient = resolveRecipient(b?.recipient);
    if (signer.hex41 === owner.hex41) throw Error('K 必须是与 A 不同的地址');
    if (recipient.hex41 === owner.hex41) throw Error('收款人 B 不能是 A 自己');
    const amount = parseTokenAmount(b?.amount, usdt.decimals);
    if (amount === null) throw Error(`金额必须是大于 0、最多 ${usdt.decimals} 位小数的数字`);
    const existing = store.getTaskByRequest(requestId);
    if (existing) {
      const d = existing.details ?? {};
      if (existing.mode !== NATIVE_USDT_TRANSFER || existing.ownerHex41 !== owner.hex41 || d.signerHex41 !== signer.hex41
        || d.recipientHex41 !== recipient.hex41 || d.amount !== amount.toString()) {
        throw Error('requestId 已用于另一笔请求（A / K / B / 金额不同）');
      }
      return resumeTask(existing);
    }
    const live = await liveBusinessPermission(owner.hex41, signer.hex41);
    if (live.problems.length) throw Error(`不能转账：${live.problems.join('；')}`);
    const balance = await readTokenBalance(owner.hex41);
    if (balance < amount) throw Error(`A 的 USDT 余额 ${tokenText(balance)} 不足 ${tokenText(amount)}`);
    const selfSponsored = owner.hex41 === provider.hex41;
    const created = store.createTask({
      requestId, chainId, providerHex41: provider.hex41, ownerHex41: owner.hex41, ownerBase58: owner.base58,
      accountHex41: signer.hex41, tokenHex41: usdt.hex41, mode: NATIVE_USDT_TRANSFER,
      sponsored: resourceSponsor.enabled && !selfSponsored, bandwidthMode,
      details: {
        selfSponsored, signerHex41: signer.hex41, signerBase58: signer.base58, recipientHex41: recipient.hex41, recipientBase58: recipient.base58,
        ...withVirtualDetail(recipient),
        amount: amount.toString(), amountText: tokenText(amount), permissionId: live.permissionId, permissionSummary: live.summary,
      },
    });
    if (created.conflict) {
      return { conflict: resourceSponsor.taskView(created.conflict.sponsorId), message: `A 已有未完成的任务 ${created.conflict.sponsorId}（${created.conflict.mode} / ${created.conflict.approvalState}）；同一 A 的任务逐个进行` };
    }
    return prepareTransferStep(created.task);
  }

  /**
   * A's own transfer: A is the wallet TronLink has selected; the page sends the chain id TronLink's node reports and the
   * server re-checks its own node. Same requestId → the same task (terms must match); a different request while A has
   * an open task is a conflict, never a second transfer.
   */
  async function walletTransferPrepare(b) {
    const requestId = requireRequestId(b);
    const owner = toAddress(b?.owner, 'A');
    const recipient = resolveRecipient(b?.recipient);
    if (recipient.hex41 === owner.hex41) throw Error('收款人 B 不能是 A 自己');
    await requireNetwork(b?.chainId);
    await requireTokenDecimals();
    const amount = parseTokenAmount(b?.amount, usdt.decimals);
    if (amount === null) throw Error(`金额必须是大于 0、最多 ${usdt.decimals} 位小数的数字`);
    const existing = store.getTaskByRequest(requestId);
    if (existing) {
      const d = existing.details ?? {};
      if (existing.mode !== WALLET_USDT_TRANSFER || existing.ownerHex41 !== owner.hex41 || existing.chainId !== chainId
        || d.recipientHex41 !== recipient.hex41 || d.amount !== amount.toString()) {
        throw Error('requestId 已用于另一笔请求（网络 / A / B / 金额不同）');
      }
      return resumeTask(existing);
    }
    const live = await liveSigner(WALLET_USDT_TRANSFER, owner.hex41, owner.hex41);
    if (live.problems.length) throw Error(`不能转账：${live.problems.join('；')}`);
    const balance = await readTokenBalance(owner.hex41);
    if (balance < amount) throw Error(`A 的 USDT 余额 ${tokenText(balance)} 不足 ${tokenText(amount)}`);
    const selfSponsored = owner.hex41 === provider.hex41;
    const created = store.createTask({
      requestId, chainId, providerHex41: provider.hex41, ownerHex41: owner.hex41, ownerBase58: owner.base58,
      accountHex41: owner.hex41, tokenHex41: usdt.hex41, mode: WALLET_USDT_TRANSFER,
      sponsored: resourceSponsor.enabled && !selfSponsored, bandwidthMode,
      details: {
        selfSponsored, signerHex41: owner.hex41, signerBase58: owner.base58, recipientHex41: recipient.hex41, recipientBase58: recipient.base58,
        ...withVirtualDetail(recipient),
        amount: amount.toString(), amountText: tokenText(amount), tokenDecimals: usdt.decimals, permissionId: OWNER_PERMISSION_ID,
      },
    });
    if (created.conflict) {
      return { conflict: resourceSponsor.taskView(created.conflict.sponsorId), message: `A 已有未完成的任务 ${created.conflict.sponsorId}（${created.conflict.mode} / ${created.conflict.approvalState}）；同一 A 的任务逐个进行，可先查询或取消它` };
    }
    return prepareTransferStep(created.task);
  }

  const transferBroadcast = (b) => broadcastTransfer(b, NATIVE_USDT_TRANSFER);
  const walletTransferBroadcast = (b) => broadcastTransfer(b, WALLET_USDT_TRANSFER);

  async function broadcastTransfer(b, mode) {
    requireBroadcast();
    taskOf(b, [mode]);
    const { task, op, idempotent } = await loadSigningOperation(b, TRANSFER_KIND[mode]);
    if (idempotent) return idempotent;
    const signedOp = op.broadcastState === 'PREPARED' ? await recordCheckedSignature(op, takeWalletSignature(op, b?.signed), mode) : op;
    return relaySigned(task, op, signedOp, mode);
  }

  /** The one signature must recover to the expected signer and pass getsignweight before it is stored; no store, no broadcast. */
  async function recordCheckedSignature(op, signed, mode, { within = null } = {}) {
    const e = op.expected;
    const signerText = `${OWNER_SIGNED_MODES.includes(mode) ? 'A' : 'K'} ${base58(e.signerHex41)}`;
    const [who] = txSigners(ethers, signed);
    if (who !== e.signerHex41) throw Error(`签名来自 ${who ? base58(who) : '无法恢复的地址'}，不是 ${signerText}；未保存、未广播`);
    const weight = signWeightProblems(await chain.signWeight(signed), { permissionId: e.permissionId, signers: [e.signerHex41] });
    if (weight.length) throw Error(`getsignweight 未通过：${weight.join('; ')}；未保存、未广播`);
    return resourceSponsor.recordSignedOwnerOperation(op.operationId, signed, { within });
  }

  /** The signer's permission changed: the unsent copy is dropped, the task fails and its delegation is reclaimed. */
  async function refuseChangedSigner(task, op, mode, live, when) {
    const label = signerLabel(mode);
    resourceSponsor.expireOwnerOperation(op.operationId, `${label}在${when}发生变化`);
    store.updateTask(task.sponsorId, { approvalState: 'FAILED', error: `${label}已变化：${live.problems.join('；')}` }, { fromApproval: ['EXPIRED', 'WAITING_SIGNATURE'] });
    resourceSponsor.refreshTask(task.sponsorId);
    const reclaim = await reclaimQuietly(task.sponsorId);
    return view(task.sponsorId, { needNewRequest: true, reclaim, message: `${label}在${when}已变化，未广播` });
  }

  /** Post-sign checks on the stored copy (signer, expiry, balance, energy split, resources), then the one broadcast. */
  async function relaySigned(task, op, signedOp, mode, { beforeBroadcast = async () => [] } = {}) {
    const e = op.expected;
    const live = await liveSigner(mode, task.ownerHex41, e.signerHex41);
    if (live.problems.length || live.permissionId !== e.permissionId) return refuseChangedSigner(task, op, mode, live, '签名后');
    if (expiresSoon(signedOp)) return expireForResign(task, op, '转账已接近过期，未广播；重新准备时会先等这份已签副本过期并确认未上链，再构建新交易并重新签名');
    const balance = await readTokenBalance(task.ownerHex41);
    if (balance < BigInt(e.amount)) {
      return view(task.sponsorId, { signatureKept: true, message: `签名已保存但未广播：A 的 USDT 余额 ${tokenText(balance)} 不足 ${tokenText(BigInt(e.amount))}` });
    }
    const energySplit = await energyBudget(e.energyTotalNeedPoints ?? e.energyNeedPoints, task.ownerHex41);
    log({ event: 'energy-budget', phase: 'post-sign', sponsorId: task.sponsorId, callerNeedPoints: energySplit.callerNeedPoints, originCoveredPoints: energySplit.originCoveredPoints });
    const ensured = await resourceSponsor.ensureResources(store.getTask(task.sponsorId), {
      energyNeedPoints: energySplit.callerNeedPoints,
      bandwidthNeedPoints: resourceSponsor.bandwidthPointsForTx(signedOp.signedTx, { signed: true }).toString(),
      phase: `${PHASE[mode]}:post-sign`,
    });
    if (!ensured.ready) return { ...gateView(task.sponsorId, ensured, '资源委托'), signatureKept: true, energySplit };
    if (expiresSoon(signedOp)) return expireForResign(task, op, '等待资源期间转账已接近过期，未广播；重新准备时会先等这份已签副本过期并确认未上链，再构建新交易并重新签名');
    const held = await beforeBroadcast(signedOp);
    if (held.length) return view(task.sponsorId, { signatureKept: true, broadcastHeld: true, energySplit, message: `已签名但未广播：${held.join('；')}` });
    return { ...(await broadcastAndSettle(task, op)), energySplit };
  }

  // ------------------------------------------------------------------ server-signed transfer (local wallet)

  /** Own node on the service network and the token's decimals confirmed; no client-reported chain id in this mode. */
  async function requireOwnNetwork() {
    const own = Number(await assertNetwork());
    if (own !== chainId) throw Error(`服务端节点的 chainId ${own} 不是 ${chainId}；拒绝处理`);
    await requireTokenDecimals();
  }

  function serverTerms({ ownerHex41, recipientHex41, amount }) {
    const owner = toAddress(ownerHex41, 'A');
    const recipient = resolveRecipient(recipientHex41);
    if (recipient.hex41 === owner.hex41) throw Error('收款人 B 不能是 A 自己');
    const units = BigInt(amount);
    if (units <= 0n) throw Error('金额必须大于 0');
    return { owner, recipient, units };
  }

  /**
   * Read-only estimate shown before the passkey approval: A's plain owner permission, balance, the call's energy
   * (with A's share after the origin's terms) and bandwidth. Nothing is reserved, delegated, built for signing or stored.
   */
  async function serverTransferEstimate(terms) {
    const { owner, recipient, units } = serverTerms(terms);
    await requireOwnNetwork();
    const live = await liveSigner(SERVER_OWNER_USDT_TRANSFER, owner.hex41, owner.hex41);
    const balance = await readTokenBalance(owner.hex41);
    const data = usdtTransferCalldata({ toHex41: recipient.hex41, amount: units });
    const energy = await resourceSponsor.estimateApproveEnergy({ ownerHex41: owner.hex41, tokenHex41: usdt.hex41, data });
    const probe = await chain.buildTrigger({ ownerHex41: owner.hex41, targetHex41: usdt.hex41, data, feeLimit, permissionId: OWNER_PERMISSION_ID, windowMs });
    const bandwidthEstimatePoints = resourceSponsor.bandwidthPointsForTx(probe, { signed: false });
    const energyTotalNeedPoints = pointsWithMargin(energy.points, energyMarginBps).toString();
    return {
      plainWallet: { ok: live.problems.length === 0, problems: live.problems },
      balanceUnits: balance.toString(),
      balanceText: tokenText(balance),
      enoughBalance: balance >= units,
      energyEstimatePoints: energy.points.toString(),
      energyTotalNeedPoints,
      energySplit: await energyBudget(energyTotalNeedPoints, owner.hex41),
      bandwidthEstimatePoints: bandwidthEstimatePoints.toString(),
      bandwidthNeedPoints: transferBandwidthNeed(bandwidthEstimatePoints),
      bandwidthMode,
      selfSponsored: owner.hex41 === provider.hex41,
      sponsorEnabled: resourceSponsor.enabled,
    };
  }

  /**
   * Read-only gate before a session-authorized plan is recorded: broadcast enabled, own node on the service network,
   * A still a plain single-key owner, enough USDT. Nothing is reserved, delegated, built or stored.
   */
  async function serverTransferPreflight(terms) {
    requireBroadcast();
    const { owner, units } = serverTerms(terms);
    await requireOwnNetwork();
    const live = await liveSigner(SERVER_OWNER_USDT_TRANSFER, owner.hex41, owner.hex41);
    if (live.problems.length) throw Error(`不能转账：${live.problems.join('；')}`);
    const balance = await readTokenBalance(owner.hex41);
    if (balance < units) throw Error(`A 的 USDT 余额 ${tokenText(balance)} 不足 ${tokenText(units)}`);
    return { balanceUnits: balance.toString() };
  }

  /**
   * Starts (or resumes, same requestId and terms) the server-signed transfer for an approved plan: task, real
   * delegation and the final unsigned build. Called only after the approval; signing is serverTransferExecute.
   */
  async function serverTransferStart(b) {
    requireBroadcast();
    const requestId = requireRequestId(b);
    const planId = String(b?.planId ?? '');
    if (!planId) throw Error('planId missing');
    const { owner, recipient, units } = serverTerms(b);
    await requireOwnNetwork();
    const existing = store.getTaskByRequest(requestId);
    if (existing) {
      const d = existing.details ?? {};
      if (existing.mode !== SERVER_OWNER_USDT_TRANSFER || existing.ownerHex41 !== owner.hex41 || existing.chainId !== chainId
        || d.recipientHex41 !== recipient.hex41 || d.amount !== units.toString() || d.planId !== planId) {
        throw Error('requestId 已用于另一笔请求（网络 / A / B / 金额 / 计划不同）');
      }
      return resumeTask(existing);
    }
    const live = await liveSigner(SERVER_OWNER_USDT_TRANSFER, owner.hex41, owner.hex41);
    if (live.problems.length) throw Error(`不能转账：${live.problems.join('；')}`);
    const balance = await readTokenBalance(owner.hex41);
    if (balance < units) throw Error(`A 的 USDT 余额 ${tokenText(balance)} 不足 ${tokenText(units)}`);
    const selfSponsored = owner.hex41 === provider.hex41;
    const created = store.createTask({
      requestId, chainId, providerHex41: provider.hex41, ownerHex41: owner.hex41, ownerBase58: owner.base58,
      accountHex41: owner.hex41, tokenHex41: usdt.hex41, mode: SERVER_OWNER_USDT_TRANSFER,
      sponsored: resourceSponsor.enabled && !selfSponsored, bandwidthMode,
      details: {
        selfSponsored, planId, signerHex41: owner.hex41, signerBase58: owner.base58, recipientHex41: recipient.hex41, recipientBase58: recipient.base58,
        ...withVirtualDetail(recipient),
        amount: units.toString(), amountText: tokenText(units), tokenDecimals: usdt.decimals, permissionId: OWNER_PERMISSION_ID,
      },
    });
    if (created.conflict) {
      return { conflict: resourceSponsor.taskView(created.conflict.sponsorId), message: `A 已有未完成的任务 ${created.conflict.sponsorId}（${created.conflict.mode} / ${created.conflict.approvalState}）；同一 A 的任务逐个进行` };
    }
    return prepareTransferStep(created.task);
  }

  /** The service's copy of A's signature: the recorded tx (txID re-derived from raw_data_hex) plus exactly one signature. */
  function takeServerSignature(op, signed) {
    const rawHex = String(op.unsignedTx?.raw_data_hex ?? '');
    if (!signed?.txID || ethers.sha256('0x' + rawHex).slice(2) !== op.txID || signed.txID !== op.txID || signed.raw_data_hex !== rawHex
      || (signed.raw_data !== undefined && canonicalJson(signed.raw_data) !== canonicalJson(op.unsignedTx.raw_data)) || !appendsOneSignature(op.unsignedTx, signed)) {
      throw Error('签名模块返回的交易与记录的交易不一致（raw_data / txID / 签名数），未保存、未广播');
    }
    return { ...op.unsignedTx, signature: [...signed.signature] };
  }

  /**
   * Signs and relays the current SERVER_TRANSFER: before signing, A's live owner permission, expiry, balance and the
   * resources under the current split are checked, then `approvalProblems()` (plan approval, passkey, pause) must be
   * empty; `sign(op)` returns the signed copy. A copy already stored (SIGNED) is relayed as is, never re-signed.
   * `recordSigned(op, signed)` runs in the transaction that stores the copy (throwing stores nothing, sends nothing).
   * `beforeBroadcast(signedOp)` can still hold a stored copy back (e.g. cancel requested, provenance gone).
   */
  async function serverTransferExecute(b, { sign, approvalProblems, beforeBroadcast, recordSigned = null }) {
    requireBroadcast();
    const mode = SERVER_OWNER_USDT_TRANSFER;
    const { task, op, idempotent } = await loadSigningOperation({ sponsorId: taskOf(b, [mode]).sponsorId }, SERVER_TRANSFER);
    if (idempotent) return idempotent;
    if (op.broadcastState === 'SIGNED') return relaySigned(task, op, op, mode, { beforeBroadcast });
    const e = op.expected;
    const live = await liveSigner(mode, task.ownerHex41, e.signerHex41);
    if (live.problems.length || live.permissionId !== e.permissionId) return refuseChangedSigner(task, op, mode, live, '签名前');
    if (expiresSoon(op)) return expireForResign(task, op, '转账已接近过期，未签名；会重新构建后再签名');
    const balance = await readTokenBalance(task.ownerHex41);
    if (balance < BigInt(e.amount)) return view(task.sponsorId, { notSigned: true, message: `未签名：A 的 USDT 余额 ${tokenText(balance)} 不足 ${tokenText(BigInt(e.amount))}` });
    const energySplit = await energyBudget(e.energyTotalNeedPoints ?? e.energyNeedPoints, task.ownerHex41);
    const ensured = await resourceSponsor.ensureResources(store.getTask(task.sponsorId), {
      energyNeedPoints: energySplit.callerNeedPoints,
      bandwidthNeedPoints: resourceSponsor.bandwidthPointsForTx(op.unsignedTx, { signed: false }).toString(),
      phase: `${PHASE[mode]}:pre-sign-check`,
    });
    if (!ensured.ready) return { ...gateView(task.sponsorId, ensured, '资源委托'), notSigned: true, energySplit };
    if (expiresSoon(op)) return expireForResign(task, op, '等待资源期间转账已接近过期，未签名；会重新构建后再签名');
    const blocked = await approvalProblems();
    if (blocked.length) return view(task.sponsorId, { notSigned: true, needApproval: true, energySplit, message: `未签名：${blocked.join('；')}` });
    const signed = takeServerSignature(op, await sign(op));
    const signedOp = await recordCheckedSignature(op, signed, mode, { within: recordSigned ? () => recordSigned(op, signed) : null });
    log({ event: 'server-transfer-signed', sponsorId: task.sponsorId, txID: op.txID });
    return relaySigned(task, op, signedOp, mode, { beforeBroadcast });
  }

  const serverTaskStatus = async (b) => taskStatusInner(taskOf(b, [SERVER_OWNER_USDT_TRANSFER]).sponsorId);
  /** Re-reads a started task: unknown results by txID, reusable copies kept, an expired unsent copy rebuilt (never re-signed here). */
  const serverResume = async (b) => resumeTask(taskOf(b, [SERVER_OWNER_USDT_TRANSFER]));
  const serverCancel = async (b) => cancelTask(taskOf(b, [SERVER_OWNER_USDT_TRANSFER]), b?.reason);

  // ------------------------------------------------------------------ shared signing / broadcast / resume

  const expiresSoon = (op) => nowMs() + broadcastSafetyMs > Number(op.expirationMs);

  function expireForResign(task, op, message) {
    resourceSponsor.expireOwnerOperation(op.operationId, message);
    return view(task.sponsorId, { needResign: true, message });
  }

  /** The wallet's reply must be the recorded tx plus exactly one signature; the stored bytes are what gets broadcast. */
  function takeWalletSignature(op, signed) {
    if (!signed?.txID) throw Error('signed transaction missing');
    const rawDataChanged = signed.raw_data !== undefined && canonicalJson(signed.raw_data) !== canonicalJson(op.unsignedTx.raw_data);
    if (signed.txID !== op.txID || signed.raw_data_hex !== op.unsignedTx.raw_data_hex || rawDataChanged || !appendsOneSignature(op.unsignedTx, signed)) {
      throw Error('TronLink 返回的交易与准备的交易不一致（raw_data / txID / 签名数），未保存、未广播');
    }
    return { ...op.unsignedTx, signature: [...signed.signature] };
  }

  async function loadSigningOperation(b, kind) {
    const task = store.getTask(String(b?.sponsorId ?? ''));
    if (!task) throw Error('unknown sponsorId; prepare first');
    const op = store.getOperation(String(b?.operationId ?? task.currentOperationId ?? ''));
    if (!op || op.sponsorId !== task.sponsorId || op.kind !== kind) throw Error(`operationId is not a ${kind} of this task`);
    if (SENT.includes(op.broadcastState) || chainFinal(op) || ['REJECTED', 'EXPIRED', 'CANCELLED'].includes(op.broadcastState)) {
      if (SENT.includes(op.broadcastState)) await resourceSponsor.resolveOperation(op.operationId, { allowRebroadcast: true });
      return { task, op, idempotent: resultView(task.sponsorId, op.operationId, { idempotent: true }) };
    }
    if (op.operationId !== task.currentOperationId) throw Error('operationId is not the current operation of this task');
    if (op.broadcastState === 'SIGNED' && b?.signed?.txID && b.signed.txID !== op.txID) throw Error('signed txID does not match the recorded operation');
    return { task, op };
  }

  function resultView(sponsorId, operationId, extra = {}) {
    const op = store.getOperation(operationId);
    return {
      ...view(sponsorId),
      txID: op.txID,
      operationId,
      kind: op.kind,
      broadcast: SENT.includes(op.broadcastState) || chainFinal(op),
      receipt: { broadcastState: op.broadcastState, chainState: op.chainState, blockNumber: op.blockNumber, fees: op.fees, evidence: op.evidence, message: op.error ?? null },
      permissionId: op.kind === PERMISSION_UPDATE ? op.evidence?.permissionId ?? null : op.expected.permissionId,
      ...extra,
    };
  }

  async function broadcastAndSettle(task, op) {
    log({ event: 'native-broadcast', kind: op.kind, sponsorId: task.sponsorId, txID: op.txID });
    const out = await resourceSponsor.broadcastOwnerOperation(op.operationId);
    log({ event: 'native-result', kind: op.kind, txID: op.txID, broadcastState: out.broadcastState, chainState: out.chainState });
    const after = resourceSponsor.refreshTask(task.sponsorId);
    const reclaim = after.approvalState === 'SUCCESS' ? await reclaimQuietly(task.sponsorId) : null;
    return resultView(task.sponsorId, op.operationId, { reclaim });
  }

  async function resumeTask(task) {
    const sponsorId = task.sponsorId;
    const current = task.currentOperationId ? store.getOperation(task.currentOperationId) : lastOwnerOperation(sponsorId);
    if (current && SENT.includes(current.broadcastState) && !chainFinal(current)) {
      await resourceSponsor.resolveOperation(current.operationId, { allowRebroadcast: true });
    }
    task = resourceSponsor.refreshTask(sponsorId);
    if (task.approvalState === 'SUCCESS') return taskStatusInner(sponsorId);
    if (task.approvalState === 'FAILED' || task.approvalState === 'CANCELLED') {
      const reclaim = task.open ? await reclaimQuietly(sponsorId) : null;
      return view(sponsorId, { needNewRequest: true, reclaim, message: task.open ? '该任务已结束，服务方正在回收资源；回收完成后可用新的请求重新发起' : '该请求对应的任务已结束，请重新发起' });
    }
    if (task.approvalState === 'PENDING' || task.approvalState === 'UNKNOWN') return view(sponsorId);
    if (task.approvalState === 'WAITING_SIGNATURE') {
      const op = task.currentOperationId ? store.getOperation(task.currentOperationId) : null;
      const reusable = () => op && OPEN_WALLET_STATES.includes(op.broadcastState) && Number(op.expirationMs) > nowMs() + reuseMinMs;
      if (reusable()) {
        if (!TRANSFER_KINDS.includes(op.kind)) return view(sponsorId);
        // Existing delegations are reused, but only after re-reading what A actually has available now.
        const energySplit = await energyBudget(op.expected.energyTotalNeedPoints ?? op.expected.energyNeedPoints, task.ownerHex41);
        const ensured = await resourceSponsor.ensureResources(store.getTask(sponsorId), {
          energyNeedPoints: energySplit.callerNeedPoints,
          bandwidthNeedPoints: op.expected.bandwidthNeedPoints,
          phase: `${PHASE[task.mode]}:resume`,
        });
        if (!ensured.ready) return { ...gateView(sponsorId, ensured, '资源委托'), energySplit };
        if (reusable()) return view(sponsorId, { resumed: true, energySplit });
      }
      if (op) resourceSponsor.expireOwnerOperation(op.operationId, `${op.kind} expired before it was signed / broadcast`);
    }
    const fresh = store.getTask(sponsorId);
    return fresh.mode === NATIVE_PERMISSION_SETUP ? prepareSetupStep(fresh) : prepareTransferStep(fresh);
  }

  async function taskStatusInner(sponsorId) {
    const op = lastOwnerOperation(sponsorId);
    if (op && SENT.includes(op.broadcastState) && !chainFinal(op)) await resourceSponsor.resolveOperation(op.operationId, { allowRebroadcast: true });
    let task = resourceSponsor.refreshTask(sponsorId);
    const extra = {};
    if (task.approvalState === 'SUCCESS') {
      extra.done = true;
      if (task.open) extra.reclaim = await reclaimQuietly(sponsorId);
      resourceSponsor.settleTask(sponsorId);
      task = store.getTask(sponsorId);
      const landed = op ? store.getOperation(op.operationId) : null;
      if (landed?.kind === PERMISSION_UPDATE) extra.permissionId = landed.evidence?.permissionId ?? null;
      if (TRANSFER_KINDS.includes(landed?.kind)) {
        extra.transfer = {
          txID: landed.txID, permissionId: landed.expected.permissionId, from: base58(landed.expected.ownerHex41), to: base58(landed.expected.toHex41),
          amount: landed.expected.amount, amountText: tokenText(BigInt(landed.expected.amount)), blockNumber: landed.blockNumber, transferEventVerified: landed.evidence?.ok === true,
          virtualTo: task.details?.virtualRecipientBase58 ?? null,
        };
      }
      if (extra.reclaim && extra.reclaim.reclaimed === false && extra.reclaim.error) {
        extra.reclaimNote = '资源回收未完成（由恢复任务继续重试）；不影响已成功的业务交易，也不会重发该交易';
      }
    } else if (task.approvalState === 'FAILED' || task.approvalState === 'CANCELLED') {
      if (task.open) extra.reclaim = await reclaimQuietly(sponsorId);
    }
    return view(sponsorId, extra);
  }

  function taskOf(b, modes) {
    const sponsorId = String(b?.sponsorId ?? '');
    const task = store.getTask(sponsorId);
    if (!task || !modes.includes(task.mode)) throw Error('unknown sponsorId for this entry');
    return task;
  }

  const taskStatus = async (b) => taskStatusInner(taskOf(b, SERVICE_MODES).sponsorId);
  const walletTaskStatus = async (b) => taskStatusInner(taskOf(b, [WALLET_USDT_TRANSFER]).sponsorId);

  /** The wallet declined or the user gave up: CANCELLED (refused while a broadcast is in flight), then reclaim. */
  async function cancelTask(task, reason) {
    if (TRANSFER_KIND[task.mode]) {
      // A server-signed copy that was never sent (SIGNED, not BROADCASTING) cannot land: only this service holds it.
      const heldHere = (o) => task.mode === SERVER_OWNER_USDT_TRANSFER && o.broadcastState === 'SIGNED';
      const live = (await signedCopiesBlocking(task.sponsorId)).filter((o) => !chainFinal(o) && !heldHere(o));
      if (live.length) throw Error(`已签名的转账 ${live[0].txID} 在过期前仍可能上链，暂不能取消；请等它过期或上链后再查询`);
    }
    const reclaim = await resourceSponsor.cancelTask(task.sponsorId, String(reason ?? 'cancelled by user').slice(0, 200));
    return view(task.sponsorId, { reclaim });
  }
  const cancel = async (b) => cancelTask(taskOf(b, SERVICE_MODES), b?.reason);
  const walletCancel = async (b) => cancelTask(taskOf(b, [WALLET_USDT_TRANSFER]), b?.reason);

  return {
    status,
    setupPrepare,
    setupBroadcast,
    transferPrepare,
    transferBroadcast,
    taskStatus,
    cancel,
    walletStatus,
    walletTransferPrepare,
    walletTransferBroadcast,
    walletTaskStatus,
    walletCancel,
    broadcastEnabled,
    resolveRecipient,
    serverTransferEstimate,
    serverTransferPreflight,
    serverTransferStart,
    serverTransferExecute,
    serverResume,
    serverTaskStatus,
    serverCancel,
    contractTypeRestriction: CONTRACT_TYPE_TRIGGER_SMART_CONTRACT,
  };
}
