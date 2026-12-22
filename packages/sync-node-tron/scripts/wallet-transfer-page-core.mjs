// Decisions of the TronLink wallet-transfer page that do not touch the DOM, so they run under node --test as well:
// how to read TronLink's connect reply, which TronLink messages invalidate a prepared transfer, and the checks
// before TronLink signs and before the signed copy goes to the server.
import { appendsOneSignature } from './gov-core.mjs';
import { OWNER_PERMISSION_ID, checkNativeTransferTx, plainWalletProblems } from './native-permission-core.mjs';

const OPEN_TRANSFER_CODES = Object.freeze(['SUBMITTED', 'UNCONFIRMED']);

/** Keep polling while the transfer is unresolved or the delegation reclaim is not yet confirmed on chain. */
export const needsPolling = (r) => OPEN_TRANSFER_CODES.includes(r?.transferStatus?.code) || r?.reclaimStatus?.code === 'PENDING';

/** The reclaim as confirmed on chain (not just requested); empty while the task still holds its delegation. */
export function reclaimLine(r) {
  const s = r?.reclaimStatus;
  if (!s || s.code === 'HELD') return '';
  const txs = (s.undelegates ?? []).map((o) => `${o.resource} ${o.txID}（${o.chainState}）`).join('，');
  const more = s.code === 'PENDING' ? '；页面会继续按回收交易的 txID 查询，直到链上确认' : '';
  return `\n资源委托：${s.label}${txs ? `；回收交易 ${txs}` : ''}${more}`;
}

/** TronLink posts these as window messages ({ message: { action } }) when the account, node or lock state changes. */
export const WALLET_CHANGE_ACTIONS = Object.freeze(['accountsChanged', 'setAccount', 'setNode', 'disconnect', 'lockWallet', 'connect']);

export function walletChangeAction(data) {
  const action = data?.message?.action;
  return typeof action === 'string' && WALLET_CHANGE_ACTIONS.includes(action) ? action : null;
}

/**
 * tron_requestAccounts → { code: 200 } connected, 4001 rejected, 4000 a request is already waiting in TronLink.
 * Older TronLink builds answer '' / nothing while the wallet is locked; unlocking happens in TronLink's own window
 * (passkey or password) — this page never calls navigator.credentials.
 */
export function interpretConnectReply(reply, { hasTronLink = true } = {}) {
  if (!hasTronLink) return { state: 'UNAVAILABLE', message: '未检测到 TronLink：请安装并启用 TronLink 扩展后刷新本页' };
  if (reply === '' || reply === null || reply === undefined) {
    return { state: 'LOCKED', message: 'TronLink 已锁定：请在 TronLink 弹窗中用通行密钥解锁，然后再点「连接 TronLink」' };
  }
  const code = Number(reply?.code);
  if (code === 200) return { state: 'CONNECTED', message: null };
  if (code === 4001) return { state: 'REJECTED', message: '你在 TronLink 中拒绝了连接；本页不会读取地址或发起任何请求' };
  if (code === 4000) return { state: 'PENDING', message: 'TronLink 中已有一个连接请求在等待处理：请先在钱包中处理它' };
  return { state: 'REJECTED', message: `TronLink 未授权本页（${reply?.message ?? code}）` };
}

/** After an accepted connect, TronLink must expose an unlocked account (defaultAddress) before anything is read. */
export function connectedAccount(tronWeb) {
  const base58 = tronWeb?.ready ? tronWeb.defaultAddress?.base58 : null;
  return typeof base58 === 'string' && base58 ? base58 : null;
}

/**
 * The wallet must still be the A and the network the plan was prepared for. `epoch` changes on every TronLink
 * account / node message, so a plan prepared before a switch can never be signed or submitted after it.
 */
export function walletDriftProblems({ planned, current }) {
  const problems = [];
  if (!current.address) problems.push('TronLink 当前没有已解锁的账户');
  else if (current.address !== planned.address) problems.push(`TronLink 当前账户 ${current.address} 不是准备时的 A ${planned.address}`);
  if (current.chainId !== planned.chainId) problems.push(`TronLink 当前网络 chainId ${current.chainId ?? '未知'} 不是准备时的 ${planned.chainId}`);
  if (current.epoch !== planned.epoch) problems.push('准备之后 TronLink 的账户或网络发生过变化');
  return problems;
}

/**
 * Before TronLink signs: the server's step is A's own transfer under the owner permission, A is a plain single-key
 * wallet on TronLink's own node, and the transaction is exactly A → USDT.transfer(B, amount) with time left to submit.
 */
export function checkBeforeSign(ethers, { next, account, ownerHex41, ownerBase58, tokenHex41, toHex41, amount, feeLimit, windowMs, nowMs, minRemainingMs }) {
  if (next?.kind !== 'WALLET_TRANSFER') return ['服务端返回的不是钱包转账'];
  const problems = [];
  if (Number(next.permissionId) !== OWNER_PERMISSION_ID) problems.push(`服务端要求 Permission_id ${next.permissionId}，不是默认 owner 权限`);
  if (next.callerMustBe !== ownerBase58) problems.push(`服务端要求的签名人 ${next.callerMustBe} 不是 A ${ownerBase58}`);
  try {
    problems.push(...plainWalletProblems(account, ownerHex41).map((p) => `A 不是普通单签钱包：${p}`));
  } catch (e) {
    problems.push(`读不到 A 的权限：${e?.message ?? e}`);
  }
  problems.push(...checkNativeTransferTx(ethers, next.tx, {
    ownerHex41, tokenHex41, toHex41, amount, permissionId: OWNER_PERMISSION_ID, ownerSigned: true, feeLimit, nowMs, windowMs,
  }));
  const remaining = Number(next.tx?.raw_data?.expiration) - nowMs;
  if (!(remaining > minRemainingMs)) problems.push(`交易剩余有效期 ${Math.max(0, Math.floor(remaining / 1000))} 秒，不足以签名并提交`);
  return problems;
}

/** Shown under the recipient field: the address the transfer will actually pay on chain (resolveDepositAddress output). */
export function recipientNotice(resolution) {
  if (!resolution) return '';
  if (!resolution.virtual) return `实际链上接收地址：${resolution.receiver.base58}`;
  return [
    `${resolution.entered.base58} 是 SyncNode 虚拟收款地址。`,
    `本页会把 USDT 转给实际链上接收地址：${resolution.receiver.base58}`,
    `只有经本页解析的付款会这样转；在 TronLink 或其他钱包中直接转给 ${resolution.entered.base58}，仍会转入该地址本身。`,
  ].join('\n');
}

/** A virtual recipient needs the user's explicit confirmation of that exact receiver before anything is prepared. */
export function receiverConfirmProblems(resolution, confirmedHex41) {
  if (!resolution) return ['收款人 B 不是有效的 TRON 地址'];
  if (resolution.virtual && confirmedHex41 !== resolution.receiver.hex41) {
    return [`收款人是虚拟收款地址：请先核对实际链上接收地址 ${resolution.receiver.base58} 并勾选确认`];
  }
  return [];
}

/** Before the signed copy goes to the server: the same transaction plus exactly one signature, not yet expired. */
export function checkAfterSign({ prepared, signed, nowMs, minRemainingMs }) {
  const problems = [];
  if (!appendsOneSignature(prepared, signed)) problems.push('TronLink 返回的交易与核对过的不一致（txID / raw_data_hex / 签名数）');
  const remaining = Number(prepared?.raw_data?.expiration) - nowMs;
  if (!(remaining > minRemainingMs)) problems.push('签名完成时交易已接近过期');
  return problems;
}
