import type { SyncNodeSignerUnsupportedReason } from 'features/SyncNodeDelegate/syncNodeRawAuthorizationSigner'
import { useTranslation } from 'react-i18next'

export type SyncNodeDelegateCopy = {
  title: string
  intro: string
  labels: {
    token: string
    total: string
    validity: string
    maxPerPull: string
    maxPerDay: string
    treasury: string
    delegate: string
    signBefore: string
  }
  standingStatement: string
  replacementTitle: string
  replacementWarning: (current: string) => string
  authorize: string
  completeWithoutSignature: string
  cancel: string
  close: string
  signing: string
  submitting: string
  confirming: string
  confirmingExhausted: string
  recheck: string
  confirmed: string
  rejected: string
  alreadyAuthorized: string
  failedTitle: string
  unsupportedTitle: string
  unsupported: Record<SyncNodeSignerUnsupportedReason, string>
  days: (n: number) => string
  hours: (n: number) => string
  settings: {
    title: string
    loading: string
    active: string
    inactive: string
    disabled: string
    pullableNow: string
    authorize: string
    revoke: string
    revoking: string
    revoked: string
    revokePending: string
    revokeUnavailable: string
  }
}

const zh: SyncNodeDelegateCopy = {
  title: 'SyncNode 授权',
  intro:
    '你只需签一份 EIP-7702 授权，无需支付 gas。钱包弹窗只会显示一个合约地址，请先确认以下条款：',
  labels: {
    token: '代币',
    total: '授权总额度',
    validity: 'Permit2 授权有效期',
    maxPerPull: '单笔上限',
    maxPerDay: '每日上限',
    treasury: '收款 Treasury',
    delegate: '委托合约',
    signBefore: '需在此时间前完成',
  },
  standingStatement:
    '授权后，系统可在上述额度与单笔/每日上限内，多次将你的代币划转到固定 Treasury，每笔不会再请求你确认。' +
    '这是持续划转权限，不是逐笔授权。委托合约不能转走你的代币，也不能执行其他调用。你可以随时在“智能钱包”设置中撤销。',
  replacementTitle: '将替换现有委托',
  replacementWarning: (current) =>
    `你的地址当前委托给 ${current}。签名会替换这项委托：该合约提供的功能（例如智能钱包功能）将在你的地址上失效。` +
    '替换委托不会撤销你此前从该地址发出的授权（approve）。',
  authorize: '签名并授权',
  completeWithoutSignature: '完成授权（无需再次签名）',
  cancel: '取消',
  close: '关闭',
  signing: '请在钱包中确认这一份 EIP-7702 授权…',
  submitting: '后端正在代付 gas 完成委托与激活…',
  confirming: '确认中：交易可能已上链，正在核对链上状态。请勿重新签名。',
  confirmingExhausted: '仍在确认中。可稍后点击“重新检查”，或在“智能钱包”设置中查看状态。请勿重新签名。',
  recheck: '重新检查',
  confirmed: '授权成功：委托、bootstrap 与 Permit2 激活均已在链上确认。',
  rejected: '你已在钱包中取消签名，未提交任何内容。',
  alreadyAuthorized: '该地址已完成 SyncNode 授权。',
  failedTitle: '授权未完成',
  unsupportedTitle: '暂不支持一签授权',
  unsupported: {
    wrongChain: 'SyncNode 一签授权目前仅支持 Sepolia，请切换网络。',
    noWallet: '请先连接钱包。',
    unverifiedSigner:
      '当前钱包未经验证可为任意委托合约签署原始 EIP-7702 授权，暂不支持该一签方式。我们不会通过其他方式强行获取此能力。',
  },
  days: (n) => `${n} 天`,
  hours: (n) => `${n} 小时`,
  settings: {
    title: 'SyncNode 授权',
    loading: '正在读取授权状态…',
    active: '已授权',
    inactive: '未授权',
    disabled: '已停用（已撤销）',
    pullableNow: '当前可划转',
    authorize: '授权',
    revoke: '撤销授权',
    revoking: '正在撤销…',
    revoked: '已撤销：停用开关与 Permit2 lockdown 已上链。',
    revokePending: '撤销确认中，请稍后刷新查看。请勿重复提交。',
    revokeUnavailable: '当前地址未委托到 SyncNode 委托合约，无法用签名撤销；请在钱包中直接发送 lockdown 交易。',
  },
}

const en: SyncNodeDelegateCopy = {
  title: 'SyncNode authorization',
  intro:
    'You sign one EIP-7702 authorization and pay no gas. Your wallet will only show a contract address, so review these terms first:',
  labels: {
    token: 'Token',
    total: 'Total authorized',
    validity: 'Permit2 allowance valid for',
    maxPerPull: 'Per-transfer limit',
    maxPerDay: 'Daily limit',
    treasury: 'Receiving treasury',
    delegate: 'Delegate contract',
    signBefore: 'Complete before',
  },
  standingStatement:
    'After you authorize, the system may transfer your tokens to the fixed treasury multiple times within the limits above, ' +
    'without asking you to confirm each transfer. This is a standing authorization, not a per-transfer approval. ' +
    'The delegate cannot transfer your tokens or call anything else. You can revoke it any time in Smart wallet settings.',
  replacementTitle: 'This replaces your current delegation',
  replacementWarning: (current) =>
    `Your address is currently delegated to ${current}. Signing replaces that delegation: features of that contract ` +
    '(for example smart-wallet functions) stop working on your address. Approvals you already granted from this address are not revoked by the replacement.',
  authorize: 'Sign and authorize',
  completeWithoutSignature: 'Complete authorization (no new signature)',
  cancel: 'Cancel',
  close: 'Close',
  signing: 'Confirm the single EIP-7702 authorization in your wallet…',
  submitting: 'The backend is applying the delegation and activation (it pays the gas)…',
  confirming: 'Confirming: the transaction may already be on chain. Checking chain state — do not sign again.',
  confirmingExhausted:
    'Still confirming. Check again later or look at Smart wallet settings. Do not sign again.',
  recheck: 'Check again',
  confirmed: 'Authorized: delegation, bootstrap and Permit2 activation are confirmed on chain.',
  rejected: 'You cancelled the signature in your wallet. Nothing was submitted.',
  alreadyAuthorized: 'This address already has an active SyncNode authorization.',
  failedTitle: 'Authorization not completed',
  unsupportedTitle: 'One-signature authorization not supported',
  unsupported: {
    wrongChain: 'SyncNode one-signature authorization currently runs on Sepolia only. Switch networks.',
    noWallet: 'Connect a wallet first.',
    unverifiedSigner:
      'This wallet is not verified to sign a raw EIP-7702 authorization for an arbitrary delegate, so the one-signature flow is not available. We do not work around this in the app.',
  },
  days: (n) => `${n} day${n === 1 ? '' : 's'}`,
  hours: (n) => `${n} hour${n === 1 ? '' : 's'}`,
  settings: {
    title: 'SyncNode authorization',
    loading: 'Reading authorization…',
    active: 'Active',
    inactive: 'Not authorized',
    disabled: 'Disabled (revoked)',
    pullableNow: 'Transferable now',
    authorize: 'Authorize',
    revoke: 'Revoke authorization',
    revoking: 'Revoking…',
    revoked: 'Revoked: the kill switch and Permit2 lockdown are on chain.',
    revokePending: 'Revocation is confirming. Refresh later; do not submit again.',
    revokeUnavailable:
      'This address is not delegated to a SyncNode delegate, so it cannot revoke by signature. Send a lockdown transaction from your wallet instead.',
  },
}

export function getSyncNodeDelegateCopy(language: string | undefined): SyncNodeDelegateCopy {
  return language?.toLowerCase().startsWith('zh') ? zh : en
}

export function useSyncNodeDelegateCopy(): SyncNodeDelegateCopy {
  const { i18n } = useTranslation()
  return getSyncNodeDelegateCopy(i18n.language)
}

export function formatValidity(copy: Pick<SyncNodeDelegateCopy, 'days' | 'hours'>, seconds: number): string {
  const days = Math.floor(seconds / 86_400)
  return days >= 1 ? copy.days(days) : copy.hours(Math.max(1, Math.round(seconds / 3_600)))
}
