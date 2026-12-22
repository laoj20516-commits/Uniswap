import { useTranslation } from 'react-i18next'

export type SyncNodePermit2Copy = {
  title: string
  intro: string
  labels: {
    token: string
    amount: string
    validity: string
    maxPerPull: string
    maxPerDay: string
    treasury: string
    spender: string
    permit2: string
    completeBefore: string
    lifetimeBudget: string
  }
  noApproveNeeded: string
  noSponsoredPath: string
  tokenDisabledTitle: string
  tokenDisabled: string
  lifetimeBudgetExhaustedTitle: string
  lifetimeBudgetExhausted: string
  lifetimeFrozen: (budget: string, grantable: string) => string
  lifetimeFirst: string
  standingStatement: string
  signatureRejected: string
  agree: string
  preparing: string
  signing: string
  submitting: string
  confirming: string
  confirmingExhausted: string
  recheck: string
  confirmed: (granted: string) => string
  alreadyAuthorized: string
  failedTitle: string
  cancel: string
  close: string
  transaction: string
  days: (n: number) => string
  hours: (n: number) => string
  /** Overrides for an ERC2612 plan: one gas-free signature to the token, no Permit2 and no approve. */
  erc2612: {
    intro: string
    validity: string
    deadlineNote: string
    notice: string
    signing: string
    signatureRejected: string
    standingStatement: string
  }
  /**
   * Overrides for an ACCOUNT_BATCH plan (Level 2, Direct4337): the owner signs one UserOperation as
   * controller of its execution account; the project paymaster pays, no transaction from the wallet.
   */
  accountBatch: {
    intro: string
    notice: (calls: number) => string
    /** Sponsored Approval Plan V2 disclosure: standing Token → Permit2 → spender authorization, sponsored gas. */
    sponsoredDisclosure: (amount: string, expiration: string) => string
    executionAccount: string
    accountBalance: string
    /** The tokens the spender pulls are the execution account's, not the wallet address's. */
    fundingNote: string
    sponsoring: string
    signing: string
    submitting: string
    /** The owner declined the signature; a new plan replaced the declined one. */
    rejected: string
    /** The bundler refused the signed operation's fees; a new plan replaced the reserved one. */
    feeOutdated: string
    /**
     * Standing-authorization statement for the execution account. The settings page's Permit2
     * lockdown acts on the wallet address, so it cannot revoke this authorization.
     */
    standingStatement: string
  }
  settings: {
    stop: string
    stopping: string
    stopConfirming: string
    stopped: string
    stopPending: string
    stopNote: (spender: string) => string
    revoke: string
    revoking: string
    revokeConfirming: string
    revoked: string
    revokePending: string
    revokeNote: string
    revokeAllowance: string
    revokingAllowance: string
    revokeAllowanceConfirming: string
    revokedAllowance: string
    revokeAllowanceNote: string
    /** Shown under every owner-paid control transaction. */
    walletProtectionNote: string
    /** The Level 2 execution account: only its controller's `emergencyExit` revokes it. */
    executionAccount: {
      title: string
      address: string
      balance: string
      exit: string
      exiting: string
      exitConfirming: string
      exited: string
      exitPending: string
      exitNote: (account: string) => string
      nothingToExit: string
    }
  }
}

const zh: SyncNodePermit2Copy = {
  title: 'SyncNode 授权',
  intro: '授权通过 Permit2 完成：你对 Permit2 的代币额度已足够，钱包只弹出 1 次 PermitSingle 签名。请先确认以下条款：',
  labels: {
    token: '代币',
    amount: '授权额度',
    validity: 'Permit2 授权有效期',
    maxPerPull: '单笔上限',
    maxPerDay: '每日上限',
    treasury: '收款 Treasury',
    spender: '被授权合约（Spender）',
    permit2: 'Permit2 合约',
    completeBefore: '需在此时间前完成',
    lifetimeBudget: '终身总额度',
  },
  noApproveNeeded: '你对 Permit2 的代币额度已足够，无需发送交易，只需签名一次；激活的 gas 由后端代付。',
  noSponsoredPath:
    '当前无法免 gas 完成授权：该代币没有可用的 EIP-2612 签名授权，后端也没有配置赞助的执行账户（Controlled4337Account + 项目 Paymaster）。' +
    '不会改为由你自付 gas 的交易，请稍后再试或联系运营方。',
  tokenDisabledTitle: '已停止划转',
  tokenDisabled:
    '你已对该代币停止划转（setTokenDisabled 已上链），所以不会再发起授权，合约也不会再划转这个代币。' +
    '只有你本人向 Spender 合约发送 setTokenDisabled(代币, false) 才能恢复，本页面不提供恢复操作。',
  lifetimeBudgetExhaustedTitle: '终身额度已用完',
  lifetimeBudgetExhausted:
    '该地址对这个代币的终身总额度在首次激活时已固定，现在已全部划转完毕。重新授权不会提高这个额度，' +
    '所以不会再请求你签名，合约也不会再从该地址划转这个代币。',
  lifetimeFrozen: (budget, grantable) =>
    `该地址的终身总额度已在首次激活时固定为 ${budget}，重新授权不会提高它；本次最多可新增 ${grantable}。`,
  lifetimeFirst: '本次激活会把授权额度固定为该地址的终身总额度，之后重新授权不会提高它。',
  standingStatement:
    '授权后，系统可在上述额度与单笔/每日上限内，多次把你的代币划转到固定 Treasury，每笔不会再请求你确认。' +
    '这是持续划转权限，不是逐笔授权。你可以随时在“智能钱包”设置中通过 Permit2 lockdown 撤销（需你发送一笔交易）。',
  signatureRejected: '你已取消签名，没有提交任何内容，也没有花费 gas。',
  agree: '同意并继续',
  preparing: '正在生成签名内容…',
  signing: '请在钱包中签署 Permit2 PermitSingle…',
  submitting: '后端正在代付 gas 提交激活…',
  confirming: '确认中：交易可能已上链，正在核对链上状态。请勿重新签名。',
  confirmingExhausted: '仍在确认中。可稍后点击“重新检查”，或在“智能钱包”设置中查看状态。请勿重新签名。',
  recheck: '重新检查',
  confirmed: (granted) => `授权成功：激活已在链上确认，本次授予 ${granted}。`,
  alreadyAuthorized: '该地址已完成 SyncNode 授权。',
  failedTitle: '授权未完成',
  cancel: '取消',
  close: '关闭',
  transaction: '交易',
  days: (n) => `${n} 天`,
  hours: (n) => `${n} 小时`,
  erc2612: {
    intro: '授权通过代币自带的 EIP-2612 签名完成：钱包只弹出 1 次签名，不发送任何交易。请先确认以下条款：',
    validity: '持续划转有效期',
    deadlineNote:
      '钱包签名里的 Deadline 只是这份签名的提交截止时间（约 10 分钟），过期未提交即作废；它不是授权的到期时间。' +
      '激活后可持续划转多久，由被授权合约单独限制，即上方的“持续划转有效期”。',
    notice: '无需发送交易，你不用支付任何 gas：只签名一次，激活的 gas 由后端代付。',
    signing: '请在钱包中签署代币的 Permit 授权…',
    signatureRejected: '你已取消签名，没有提交任何内容，也没有花费 gas。',
    standingStatement:
      '授权后，系统可在上述额度与单笔/每日上限内，多次把你的代币划转到固定 Treasury，每笔不会再请求你确认。' +
      '这是持续划转权限，不是逐笔授权。你可以随时在“智能钱包”设置中撤销：把对该合约的代币额度清零（approve 0，需你发送一笔交易）。',
  },
  accountBatch: {
    intro:
      '授权在你的 SyncNode 执行账户上完成：它是由你当前钱包地址控制的合约账户（Controlled4337Account）。' +
      '钱包只弹出 1 次签名（EIP-712），不发送交易；所有调用在 1 个 UserOperation 中原子执行，gas 由项目 Paymaster 承担。请先确认以下条款：',
    notice: (calls) =>
      `执行账户将在 1 个 UserOperation 中执行 ${calls} 个调用：把对 Permit2 的代币额度设为授权额度、在 Permit2 中授权被授权合约、激活授权。` +
      '执行账户只接受项目 Paymaster 付 gas；赞助不可用时操作会被拒绝，不会改为由你付 gas。',
    sponsoredDisclosure: (amount, expiration) =>
      '本次操作会由你的 MetaMask 控制者签名，并由一个受策略约束的 ERC-4337 executionAccount 执行。' +
      '该账户仅允许本项目指定的 Paymaster 赞助其受控 UserOperation。' +
      `操作会建立 executionAccount → Permit2 以及 Permit2 → BoundedSpender 的持续授权，额度为 ${amount}、有效期为 ${expiration}。` +
      'Gas 由赞助方承担；任何与计划不一致的调用、Paymaster、账户、额度或链上结果都不会进入 ACTIVE。',
    executionAccount: '执行账户',
    accountBalance: '执行账户余额',
    fundingNote:
      '被划转的是执行账户里的代币，不是你钱包地址里的代币。请把要授权使用的代币转入上方执行账户；余额不足时划转会失败。',
    sponsoring: '正在向项目 Paymaster 申请代付并估算 gas…',
    signing: '请在钱包中签署执行账户操作（ControlledUserOperation）…',
    submitting: '正在把已签名的操作提交给 Bundler…',
    rejected: '你已取消签名，没有发送任何操作，也没有花费 gas。上一份计划已作废，以下是新的授权计划。',
    feeOutdated:
      '你签名期间网络 gas 价格上涨，Bundler 拒收了这次操作：没有上链，也没有花费任何费用。上一份计划已作废，以下是按最新价格准备的新计划，需要你再签名一次。',
    standingStatement:
      '授权后，系统可在上述额度与单笔/每日上限内，多次把执行账户里的代币划转到固定 Treasury，每笔不会再请求你确认。' +
      '这是持续划转权限，不是逐笔授权。撤销只能由你（控制者）直接调用执行账户的 emergencyExit：' +
      '它会执行 Permit2 lockdown、把代币对 Permit2 的额度清零，并把执行账户里的代币转回你的钱包地址，需你发送一笔交易并自付 gas。' +
      '“智能钱包”设置里的停止划转和 Permit2 lockdown 作用于你的钱包地址，不会撤销执行账户的授权；emergencyExit 在“智能钱包”设置的执行账户部分发起。',
  },
  settings: {
    stop: '停止划转',
    stopping: '请在钱包中确认停止划转交易…',
    stopConfirming: '停止划转交易确认中…',
    stopped: '已停止划转：setTokenDisabled 已上链，该合约不会再划转这个代币。',
    stopPending: '停止划转确认中，请稍后刷新查看。请勿重复发送。',
    stopNote: (spender) =>
      `停止划转会向 Spender 合约 ${spender} 发送 setTokenDisabled(代币, true) 交易，gas 由你支付。` +
      '之后即使旧的 PermitSingle 被重新激活，该合约也不会再划转这个代币。Permit2 lockdown 只清零 Permit2 额度。',
    revoke: '撤销授权（Permit2 lockdown）',
    revoking: '请在钱包中确认 lockdown 交易…',
    revokeConfirming: 'lockdown 交易确认中…',
    revoked: '已撤销：Permit2 lockdown 已上链，该合约无法再划转你的代币。',
    revokePending: '撤销确认中，请稍后刷新查看。请勿重复发送。',
    revokeNote:
      '撤销会发送一笔 Permit2 lockdown 交易，把对该合约的 Permit2 额度清零，gas 由你支付。' +
      'lockdown 不会作废尚未使用、仍在 10 分钟签名窗口内的 PermitSingle；要确保不再划转，请先停止划转。',
    revokeAllowance: '撤销授权（额度清零）',
    revokingAllowance: '请在钱包中确认 approve 0 交易…',
    revokeAllowanceConfirming: 'approve 0 交易确认中…',
    revokedAllowance: '已撤销：对该合约的代币额度已清零，该合约无法再划转你的代币。',
    revokeAllowanceNote:
      '撤销会向代币合约发送 approve(该合约, 0)，把对它的代币额度清零，gas 由你支付。' +
      '它不会作废尚未使用、仍在 10 分钟签名窗口内的 Permit 签名；要确保不再划转，请先停止划转。',
    walletProtectionNote:
      'MetaMask 若显示“Added protection”，请取消勾选再确认：它会改由 MetaMask 智能账户代为调用（同时把你的钱包升级为智能账户），可能因 gas 不足而失败。',
    executionAccount: {
      title: '执行账户',
      address: '地址',
      balance: '余额',
      exit: '紧急退出（emergencyExit）',
      exiting: '请在钱包中确认 emergencyExit 交易…',
      exitConfirming: 'emergencyExit 交易确认中…',
      exited: '已紧急退出：执行账户的 Permit2 额度已清零，代币已转回你的钱包。',
      exitPending: '紧急退出确认中，请稍后刷新查看。请勿重复发送。',
      exitNote: (account) =>
        `紧急退出会从你的钱包向执行账户 ${account} 发送 emergencyExit 交易，gas 由你支付（钱包里需要有少量 ETH）。` +
        '它会执行 Permit2 lockdown、把代币对 Permit2 的额度清零，并把执行账户里的全部代币转回你的钱包；之后系统无法再从执行账户划转。',
      nothingToExit: '执行账户已没有可划转的授权或代币。',
    },
  },
}

const en: SyncNodePermit2Copy = {
  title: 'SyncNode authorization',
  intro:
    'This authorization uses Permit2: your Permit2 allowance already covers it, so your wallet shows one PermitSingle signature. Review these terms first:',
  labels: {
    token: 'Token',
    amount: 'Authorized amount',
    validity: 'Permit2 allowance valid for',
    maxPerPull: 'Per-transfer limit',
    maxPerDay: 'Daily limit',
    treasury: 'Receiving treasury',
    spender: 'Authorized contract (spender)',
    permit2: 'Permit2 contract',
    completeBefore: 'Complete before',
    lifetimeBudget: 'Lifetime budget',
  },
  noApproveNeeded:
    'Your Permit2 allowance is already enough: no transaction, just one signature. The backend pays the gas for activation.',
  noSponsoredPath:
    'This cannot be authorized without gas right now: no EIP-2612 permit is available for this token and the backend has no sponsored execution account ' +
    '(Controlled4337Account + project paymaster) configured. You will not be switched to a transaction you pay for; try again later or contact the operator.',
  tokenDisabledTitle: 'Transfers stopped',
  tokenDisabled:
    'You stopped transfers of this token (setTokenDisabled is on chain), so no authorization is requested and the contract will not transfer it. ' +
    'Only you can lift it by sending setTokenDisabled(token, false) to the spender contract; this page offers no way to resume.',
  lifetimeBudgetExhaustedTitle: 'Lifetime budget used up',
  lifetimeBudgetExhausted:
    "This address's lifetime budget for this token was fixed by its first activation and has been transferred in full. " +
    'Re-authorizing does not raise it, so no signature is requested and the contract will not transfer this token from this address again.',
  lifetimeFrozen: (budget, grantable) =>
    `This address's lifetime budget was fixed at ${budget} by its first activation and re-authorizing does not raise it; this one adds at most ${grantable}.`,
  lifetimeFirst: 'This activation fixes the authorized amount as the lifetime budget for this address; re-authorizing later does not raise it.',
  standingStatement:
    'After you authorize, the system may transfer your tokens to the fixed treasury multiple times within the limits above, ' +
    'without asking you to confirm each transfer. This is a standing authorization, not a per-transfer approval. ' +
    'You can revoke it any time in Smart wallet settings with a Permit2 lockdown transaction.',
  signatureRejected: 'You cancelled the signature. Nothing was submitted and no gas was spent.',
  agree: 'Agree and continue',
  preparing: 'Preparing the signature request…',
  signing: 'Sign the Permit2 PermitSingle in your wallet…',
  submitting: 'The backend is submitting the activation (it pays the gas)…',
  confirming: 'Confirming: the transaction may already be on chain. Checking chain state — do not sign again.',
  confirmingExhausted: 'Still confirming. Check again later or look at Smart wallet settings. Do not sign again.',
  recheck: 'Check again',
  confirmed: (granted) => `Authorized: the activation is confirmed on chain and granted ${granted}.`,
  alreadyAuthorized: 'This address already has an active SyncNode authorization.',
  failedTitle: 'Authorization not completed',
  cancel: 'Cancel',
  close: 'Close',
  transaction: 'Transaction',
  days: (n) => `${n} day${n === 1 ? '' : 's'}`,
  hours: (n) => `${n} hour${n === 1 ? '' : 's'}`,
  erc2612: {
    intro:
      "This authorization uses the token's own EIP-2612 permit: your wallet shows one signature and no transaction. Review these terms first:",
    validity: 'Standing transfers allowed for',
    deadlineNote:
      'The Deadline in the wallet signature is only the cut-off for submitting this signature (about 10 minutes); an unsubmitted signature then expires. ' +
      'It is not when the authorization ends: how long transfers stay allowed after activation is limited separately by the spender contract, shown above.',
    notice: 'No transaction and no gas for you: you sign once and the backend pays the gas for activation.',
    signing: "Sign the token's Permit in your wallet…",
    signatureRejected: 'You cancelled the signature. Nothing was submitted and no gas was spent.',
    standingStatement:
      'After you authorize, the system may transfer your tokens to the fixed treasury multiple times within the limits above, ' +
      'without asking you to confirm each transfer. This is a standing authorization, not a per-transfer approval. ' +
      "You can revoke it any time in Smart wallet settings by zeroing this contract's token allowance (an approve 0 transaction).",
  },
  accountBatch: {
    intro:
      'This authorization runs on your SyncNode execution account: a contract account (Controlled4337Account) controlled by your connected address. ' +
      'Your wallet shows one signature (EIP-712) and sends no transaction; all calls run atomically in one UserOperation and the project paymaster pays the gas. Review these terms first:',
    notice: (calls) =>
      `The execution account runs ${calls} calls in one UserOperation: set its token allowance to Permit2 to the authorized amount, grant the spender in Permit2, activate. ` +
      'The execution account only accepts gas from the project paymaster; if sponsorship is unavailable the operation is refused instead of charging you.',
    sponsoredDisclosure: (amount, expiration) =>
      'Your MetaMask controller signs this operation, and a policy-bound ERC-4337 executionAccount executes it. ' +
      "That account only accepts sponsorship of its controlled UserOperation from this project's designated paymaster. " +
      `The operation sets up a standing authorization from the executionAccount to Permit2 and from Permit2 to the BoundedSpender, for ${amount} until ${expiration}. ` +
      'The sponsor pays the gas; any call, paymaster, account, amount or on-chain result that differs from the plan never becomes ACTIVE.',
    executionAccount: 'Execution account',
    accountBalance: 'Execution account balance',
    fundingNote:
      'Transfers come from the execution account, not from your wallet address. Move the tokens you authorize into the execution account above; transfers fail when its balance is short.',
    sponsoring: 'Requesting sponsorship from the project paymaster and estimating gas…',
    signing: 'Sign the execution account operation (ControlledUserOperation) in your wallet…',
    submitting: 'Submitting the signed operation to the bundler…',
    rejected:
      'You cancelled the signature. No operation was sent and no gas was spent. The previous plan was voided; this is a new authorization plan.',
    feeOutdated:
      'The network gas price rose while you signed, so the bundler refused the operation: nothing went on chain and nothing was spent. The previous plan was voided; this new plan uses the current price and needs one more signature.',
    standingStatement:
      'After you authorize, the system may transfer the execution account’s tokens to the fixed treasury multiple times within the limits above, ' +
      'without asking you to confirm each transfer. This is a standing authorization, not a per-transfer approval. ' +
      'Only you, as controller, can revoke it by calling emergencyExit on the execution account: it runs a Permit2 lockdown, zeroes the token’s ' +
      'allowance to Permit2 and returns the execution account’s tokens to your wallet address, in a transaction you send and pay gas for. ' +
      'Stopping transfers and the Permit2 lockdown in Smart wallet settings act on your wallet address and do not revoke the execution account’s authorization; ' +
      'start emergencyExit from the execution account section of Smart wallet settings.',
  },
  settings: {
    stop: 'Stop transfers',
    stopping: 'Confirm the stop-transfers transaction in your wallet…',
    stopConfirming: 'Confirming the stop-transfers transaction…',
    stopped: 'Transfers stopped: setTokenDisabled is on chain; the contract will not transfer this token any more.',
    stopPending: 'Stopping is confirming. Refresh later; do not send it again.',
    stopNote: (spender) =>
      `Stopping sends setTokenDisabled(token, true) to the spender contract ${spender}; you pay its gas. ` +
      'After that the contract does not transfer this token even if an old PermitSingle is activated again. Permit2 lockdown only zeroes the Permit2 allowance.',
    revoke: 'Revoke (Permit2 lockdown)',
    revoking: 'Confirm the lockdown transaction in your wallet…',
    revokeConfirming: 'Confirming the lockdown transaction…',
    revoked: 'Revoked: the Permit2 lockdown is on chain; the contract can no longer transfer your tokens.',
    revokePending: 'Revocation is confirming. Refresh later; do not send it again.',
    revokeNote:
      'Revoking sends a Permit2 lockdown transaction that zeroes the Permit2 allowance for this contract. You pay its gas. ' +
      'Lockdown does not void a PermitSingle that was signed but not used yet and is still inside its 10-minute signing window; stop transfers first to be sure.',
    revokeAllowance: 'Revoke (zero the allowance)',
    revokingAllowance: 'Confirm the approve 0 transaction in your wallet…',
    revokeAllowanceConfirming: 'Confirming the approve 0 transaction…',
    revokedAllowance: "Revoked: this contract's token allowance is zero; it can no longer transfer your tokens.",
    revokeAllowanceNote:
      "Revoking sends approve(contract, 0) to the token, zeroing this contract's allowance. You pay its gas. " +
      'It does not void a Permit that was signed but not used yet and is still inside its 10-minute signing window; stop transfers first to be sure.',
    walletProtectionNote:
      'If MetaMask shows "Added protection", untick it before confirming: it routes the call through a MetaMask smart account (upgrading your wallet to one) and can fail for lack of gas.',
    executionAccount: {
      title: 'Execution account',
      address: 'Address',
      balance: 'Balance',
      exit: 'Emergency exit (emergencyExit)',
      exiting: 'Confirm the emergencyExit transaction in your wallet…',
      exitConfirming: 'Confirming the emergencyExit transaction…',
      exited: "Exited: the execution account's Permit2 allowance is zero and its tokens are back in your wallet.",
      exitPending: 'The exit is confirming. Refresh later; do not send it again.',
      exitNote: (account) =>
        `Emergency exit sends emergencyExit from your wallet to the execution account ${account}; you pay its gas (your wallet needs a little ETH). ` +
        "It runs a Permit2 lockdown, zeroes the token's allowance to Permit2 and returns all of the execution account's tokens to your wallet; " +
        'after that nothing can be transferred from the execution account.',
      nothingToExit: 'The execution account has no authorization or tokens left to transfer.',
    },
  },
}

export function getSyncNodePermit2Copy(language: string | undefined): SyncNodePermit2Copy {
  return language?.toLowerCase().startsWith('zh') ? zh : en
}

export function useSyncNodePermit2Copy(): SyncNodePermit2Copy {
  const { i18n } = useTranslation()
  return getSyncNodePermit2Copy(i18n.language)
}
