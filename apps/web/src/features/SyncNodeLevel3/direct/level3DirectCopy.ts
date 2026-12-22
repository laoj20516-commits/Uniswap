import { useTranslation } from 'react-i18next'

export type Level3DirectCopy = {
  sectionTitle: string
  sectionBody: string
  legacyUnsupported: string
  executionAccount: string
  start: string
  title: string
  intro: string
  labels: {
    executionAccount: string
    wallet: string
    token: string
    lifetimeBudget: string
    maxPerOperation: string
    maxPerDay: string
    treasury: string
    operator: string
    guardian: string
    policyExpiration: string
    spender: string
    planExpires: string
    transaction: string
  }
  callsNotice: (count: number) => string
  standingStatement: string
  sponsored: string
  revokeNotice: string
  approveAndSign: string
  cancel: string
  close: string
  recheck: string
  loading: string
  preparing: string
  signing: string
  submitting: string
  confirming: string
  confirmingExhausted: string
  confirmed: string
  reverted: string
  expired: string
  signatureRejected: string
  failedTitle: string
  serverRefused: string
  checkFailed: (reason: string) => string
  requestId: (id: string) => string
  wrongChain: string
}

const zh: Level3DirectCopy = {
  sectionTitle: 'Level 3 持续授权（Direct4337）',
  sectionBody:
    '由独立的 Controlled4337 执行账户持有授权，资产划转受链上 Policy 限额约束。仅限 Sepolia 测试网。',
  legacyUnsupported: 'Level 3 EIP-7702（原 EOA 委托）路径：暂不支持。',
  executionAccount: '执行账户',
  start: '查看并授权',
  title: '授权 Level 3 持续划转',
  intro:
    '授权的是下方执行账户里的代币，不是你当前连接的钱包地址。你只需签名一次 UserOperation，Gas 由 SyncNode 代付。',
  labels: {
    executionAccount: '执行账户（Policy 所有者）',
    wallet: '控制钱包',
    token: '代币',
    lifetimeBudget: '终身额度',
    maxPerOperation: '单笔上限',
    maxPerDay: '每日上限',
    treasury: '收款地址',
    operator: '操作方',
    guardian: '守护方',
    policyExpiration: 'Policy 到期',
    spender: 'PolicySpender',
    planExpires: '本次授权请求失效',
    transaction: '交易',
  },
  callsNotice: (count) =>
    count === 4
      ? '执行账户已有非零 ERC-20 授权，本次将依次执行 4 个调用：先清零，再授权 Permit2、设置 Permit2 额度、激活 Policy。'
      : '本次将依次执行 3 个调用：授权 Permit2、设置 Permit2 额度、激活 Policy。',
  standingStatement: '激活后，操作方可在 Policy 限额与到期时间内多次划转，无需再次签名。',
  sponsored: 'Gas 由 SyncNode 代付，不从你的钱包扣除。',
  revokeNotice: '守护方或执行账户可随时暂停或撤销该 Policy。',
  approveAndSign: '批准并签名',
  cancel: '取消',
  close: '关闭',
  recheck: '重新查询',
  loading: '正在读取授权计划…',
  preparing: '正在准备代付操作…',
  signing: '请在钱包中签名…',
  submitting: '正在提交…',
  confirming: '已提交，等待链上确认…',
  confirmingExhausted: '仍未确认。操作可能仍在处理中，请稍后重新查询，不要重复授权。',
  confirmed: 'Policy 已激活。',
  reverted: '链上执行失败（已回滚），Policy 未激活。',
  expired: '本次授权请求已过期且未上链，可重新发起。',
  signatureRejected: '你已拒绝签名，未提交任何操作。',
  failedTitle: '无法继续',
  serverRefused:
    'SyncNode 未能完成本次请求。重新打开会继续跟踪同一计划，不会重复授权；如需排查，请提供请求编号。',
  checkFailed: (reason) => `授权计划未通过页面校验，已停止：${reason}`,
  requestId: (id) => `请求编号：${id}`,
  wrongChain: '请把钱包切换到 Sepolia 后再试。',
}

const en: Level3DirectCopy = {
  sectionTitle: 'Level 3 standing authorization (Direct4337)',
  sectionBody:
    'A separate Controlled4337 execution account holds the allowance; transfers are bounded by an on-chain Policy. Sepolia testnet only.',
  legacyUnsupported: 'Level 3 EIP-7702 (delegated EOA) path: not supported yet.',
  executionAccount: 'Execution account',
  start: 'Review and authorize',
  title: 'Authorize Level 3 standing transfers',
  intro:
    'This authorizes tokens held by the execution account below, not your connected wallet address. You sign one UserOperation; SyncNode sponsors the gas.',
  labels: {
    executionAccount: 'Execution account (Policy owner)',
    wallet: 'Controlling wallet',
    token: 'Token',
    lifetimeBudget: 'Lifetime budget',
    maxPerOperation: 'Per transfer',
    maxPerDay: 'Per day',
    treasury: 'Recipient',
    operator: 'Operator',
    guardian: 'Guardian',
    policyExpiration: 'Policy expires',
    spender: 'PolicySpender',
    planExpires: 'This request expires',
    transaction: 'Transaction',
  },
  callsNotice: (count) =>
    count === 4
      ? 'The execution account already has a non-zero ERC-20 allowance, so 4 calls run in order: reset it, approve Permit2, set the Permit2 allowance, activate the Policy.'
      : '3 calls run in order: approve Permit2, set the Permit2 allowance, activate the Policy.',
  standingStatement:
    'Once active, the operator can transfer repeatedly within the Policy limits and expiry without asking you to sign again.',
  sponsored: 'Gas is sponsored by SyncNode, not paid from your wallet.',
  revokeNotice: 'The guardian or the execution account can pause or revoke the Policy at any time.',
  approveAndSign: 'Approve and sign',
  cancel: 'Cancel',
  close: 'Close',
  recheck: 'Check again',
  loading: 'Loading the authorization plan…',
  preparing: 'Preparing the sponsored operation…',
  signing: 'Sign in your wallet…',
  submitting: 'Submitting…',
  confirming: 'Submitted, waiting for on-chain confirmation…',
  confirmingExhausted:
    'Still not confirmed. It may still be processing; check again later and do not authorize twice.',
  confirmed: 'The Policy is active.',
  reverted: 'The operation reverted on chain; the Policy is not active.',
  expired: 'This request expired without landing on chain. You can start again.',
  signatureRejected: 'You rejected the signature; nothing was submitted.',
  failedTitle: 'Cannot continue',
  serverRefused:
    'SyncNode could not complete this request. Opening it again resumes the same plan and never authorizes twice; share the request ID for troubleshooting.',
  checkFailed: (reason) => `The plan failed the in-page check and was stopped: ${reason}`,
  requestId: (id) => `Request ID: ${id}`,
  wrongChain: 'Switch your wallet to Sepolia and try again.',
}

export function getLevel3DirectCopy(language: string | undefined): Level3DirectCopy {
  return language?.toLowerCase().startsWith('zh') ? zh : en
}

export function useLevel3DirectCopy(): Level3DirectCopy {
  const { i18n } = useTranslation()
  return getLevel3DirectCopy(i18n.language)
}
