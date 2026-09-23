import { getBrowserDatadogRum } from 'utilities/src/logger/datadog/browserDatadogSdkLazy'
import { TransactionResponse } from '@ethersproject/abstract-provider'
import { JsonRpcSigner, Web3Provider } from '@ethersproject/providers'
import { TradeType } from '@uniswap/sdk-core'
import { popupRegistry } from 'components/Popups/registry'
import { PopupType } from 'components/Popups/types'
import { DEFAULT_TXN_DISMISS_MS, L2_TXN_DISMISS_MS } from 'constants/misc'
import { wagmiConfig } from 'components/Web3Provider/wagmiConfig'
import { isExactInput } from 'state/routing/utils'
import { clientToProvider } from 'hooks/useEthersProvider'
import ms from 'ms'
import { Action } from 'redux'
import {
  addTransaction,
  finalizeTransaction,
  updateTransactionInfo,
} from 'state/transactions/reducer'
import {
  TransactionDetails,
  TransactionInfo,
  VitalTxFields,
  WebTransactionType,
  getWebTransactionType,
} from 'state/transactions/types'
import { isPendingTx } from 'state/transactions/utils'
import { InterfaceState } from 'state/webReducer'
import { SagaGenerator, call, cancel, delay, fork, put, race, select, spawn, take } from 'typed-redux-saga'
import { TransactionStatus } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { Routing } from 'uniswap/src/data/tradingApi/__generated__'
import {
  TransactionType as UniswapTransactionType,
  WebOnlyTransactionInfo,
} from 'uniswap/src/features/transactions/types/transactionDetails'
import { AccountMeta } from 'uniswap/src/features/accounts/types'
import { isL2ChainId } from 'uniswap/src/features/chains/utils'
import {
  ApprovalEditedInWalletError,
  HandledTransactionInterrupt,
  TransactionStepFailedError,
  UnexpectedTransactionStateError,
} from 'uniswap/src/features/transactions/errors'
import { TokenApprovalTransactionStep } from 'uniswap/src/features/transactions/steps/approve'
import { Permit2TransactionStep } from 'uniswap/src/features/transactions/steps/permit2Transaction'
import { TokenRevocationTransactionStep } from 'uniswap/src/features/transactions/steps/revoke'
import {
  OnChainTransactionStep,
  SignatureTransactionStep,
  TransactionStep,
  TransactionStepType,
} from 'uniswap/src/features/transactions/steps/types'
import { SetCurrentStepFn } from 'uniswap/src/features/transactions/swap/types/swapCallback'
import {
  BridgeTrade,
  ClassicTrade,
  UniswapXTrade,
} from 'uniswap/src/features/transactions/swap/types/trade'
import { isUniswapX } from 'uniswap/src/features/transactions/swap/utils/routing'

import { parseERC20ApproveCalldata } from 'uniswap/src/utils/approvals'
import { interruptTransactionFlow } from 'uniswap/src/utils/saga'
import { percentFromFloat } from 'utilities/src/format/percent'
import noop from 'utilities/src/react/noop'
import { currencyId } from 'uniswap/src/utils/currencyId'
import { signTypedData } from 'utils/signing'
import { Transaction } from 'viem'
import { getConnectorClient, getTransaction, getTransactionReceipt } from 'wagmi/actions'
import {
  recordLiquidityE2eTraceIssue,
  recordLiquidityE2eTraceSpan,
} from 'uniswap/src/features/transactions/liquidity/liquidityE2eTrace'
import { recordLiquidityE2eDiagnostic } from 'uniswap/src/features/transactions/liquidity/liquidityE2eDiagnostics'
import { logSwapFinalized } from 'tracing/swapFlowLoggers'
import {
  LiquidityE2eIssueCode,
  buildLiquidityTxStepE2eContext,
  buildLiquidityWaitReceiptE2eContext,
  type LiquidityWaitReceiptSource,
} from 'utilities/src/e2e/liquidityForensics'

export interface HandleSignatureStepParams<
  T extends SignatureTransactionStep = SignatureTransactionStep,
> {
  account: AccountMeta
  step: T
  setCurrentStep: SetCurrentStepFn
  ignoreInterrupt?: boolean
}
export function* handleSignatureStep({
  setCurrentStep,
  step,
  ignoreInterrupt,
  account,
}: HandleSignatureStepParams) {
  // Add a watcher to check if the transaction flow is interrupted during this step
  const { throwIfInterrupted } = yield* watchForInterruption(ignoreInterrupt)

  addTransactionBreadcrumb({
    step,
    data: {
      domain: JSON.stringify(step.domain),
      values: JSON.stringify(step.values),
      types: JSON.stringify(step.types),
    },
  })

  // Trigger UI prompting user to accept
  setCurrentStep({ step, accepted: false })

  const signer = yield* call(getSigner, account.address)
  const signature = yield* call(signTypedData, signer, step.domain, step.types, step.values) // TODO(WEB-5077): look into removing / simplifying signTypedData
  // If the transaction flow was interrupted, throw an error after the step has completed
  yield* call(throwIfInterrupted)

  addTransactionBreadcrumb({ step, data: { signature }, status: 'complete' })

  return signature
}

export interface HandleOnChainStepParams<
  T extends OnChainTransactionStep = OnChainTransactionStep,
> {
  account: AccountMeta
  info: TransactionInfo
  step: T
  setCurrentStep: SetCurrentStepFn
  /** Controls whether the function allow submitting a duplicate tx (a tx w/ identical `info` to another recent/pending tx). Defaults to false. */
  allowDuplicativeTx?: boolean
  /** Controls whether the function should throw an error upon interrupt or not, defaults to `false`. */
  ignoreInterrupt?: boolean
  /** Controls whether the function should wait to return until after the transaction has confirmed. Defaults to `true`. */
  shouldWaitForConfirmation?: boolean
  /** Called when data returned from a submitted transaction differs from data originally sent to the wallet. */
  onModification?: (response: VitalTxFields) => void | Generator<unknown, void, unknown>
}
export function* handleOnChainStep<T extends OnChainTransactionStep>(
  params: HandleOnChainStepParams<T>,
) {
  const {
    account,
    step,
    setCurrentStep,
    info,
    allowDuplicativeTx,
    ignoreInterrupt,
    onModification,
  } = params
  const { chainId } = step.txRequest

  addTransactionBreadcrumb({ step, data: { ...info } })

  // Avoid sending prompting a transaction if the user already submitted an equivalent tx, e.g. by closing and reopening a transaction flow
  const duplicativeTx = yield* findDuplicativeTx(info, account, chainId, allowDuplicativeTx)
  if (duplicativeTx) {
    if (duplicativeTx.status === TransactionStatus.Confirmed) {
      addTransactionBreadcrumb({
        step,
        data: { duplicativeTx: true, hash: duplicativeTx.hash },
        status: 'complete',
      })
      return duplicativeTx.hash
    } else {
      addTransactionBreadcrumb({
        step,
        data: { duplicativeTx: true, hash: duplicativeTx.hash },
        status: 'in progress',
      })
      setCurrentStep({ step, accepted: true })
      return yield* handleOnChainConfirmation(params, duplicativeTx.hash)
    }
  }

  // Add a watcher to check if the transaction flow during user input
  const { throwIfInterrupted } = yield* watchForInterruption(ignoreInterrupt)

  // Trigger UI prompting user to accept
  setCurrentStep({ step, accepted: false })

  // Prompt wallet to submit transaction
  const submitted = yield* call(submitTransaction, params)
  const { hash, nonce, data } = submitted

  // Trigger waiting UI after user accepts
  setCurrentStep({ step, accepted: true })

  // Add transaction to local state to start polling for status
  yield* put(addTransaction({ from: account.address, info, hash, nonce, chainId }))

  if (step.txRequest.data !== data && onModification) {
    yield* call(onModification, { hash, data, nonce })
  }

  // If the transaction flow was interrupted while awaiting input, throw an error after input is received
  yield* call(throwIfInterrupted)

  return yield* handleOnChainConfirmation(params, hash, submitted.waitForConfirmations)
}

/** Waits for a transaction to complete, or immediately throws if interrupted. */
function* handleOnChainConfirmation(
  params: HandleOnChainStepParams,
  hash: string,
  waitForConfirmations?: TransactionResponse['wait'],
): SagaGenerator<string> {
  const { account, step, shouldWaitForConfirmation = true, ignoreInterrupt } = params
  const chainId = step.txRequest.chainId

  if (!shouldWaitForConfirmation) {
    // Explicit skip so ConfirmTimeout forensics can distinguish "never waited" from "stuck waiting".
    recordLiquidityE2eDiagnostic(
      'wait.receipt.skipped',
      buildLiquidityWaitReceiptE2eContext({
        stepType: step.type,
        hash,
        chainId,
        extra: { reason: 'shouldWaitForConfirmation=false' },
      }),
    )
    recordLiquidityE2eTraceIssue({
      severity: 'warn',
      code: LiquidityE2eIssueCode.WaitReceiptSkipped,
      message: `${step.type} skipped receipt wait (background spawn must finalize)`,
      context: buildLiquidityWaitReceiptE2eContext({
        stepType: step.type,
        hash,
        chainId,
        extra: { reason: 'shouldWaitForConfirmation=false' },
      }),
    })
    // Pending toast before spawn so Confirmed/Failed remount in finalize replaces it —
    // never addPopup again after this return (that raced and wiped Confirmed UI).
    // Infinity until finalize: default dismiss raced Sonner same-id Failed replace (deadline E2E).
    popupRegistry.addPopup({ type: PopupType.Transaction, hash, chainId }, hash, Infinity)
    // Detached spawn (not fork): parent returns immediately for UI, but must not cancel the
    // receipt probe — fork children are aborted when this generator returns, which left Redux
    // Pending forever (no Confirmed ActivityPopup / SWAP_TRANSACTION_COMPLETED).
    yield* spawn(function* backgroundFinalizeAfterSkippedWait() {
      const backgroundStartedAt = Date.now()
      try {
        yield* call(waitForTransaction, hash, step, account.address, chainId)
      } catch (error) {
        recordLiquidityE2eDiagnostic('wait.receipt.background_finalize_error', {
          stepType: step.type,
          hash,
          chainId,
          message: error instanceof Error ? error.message : String(error),
        })
        if (error instanceof TransactionStepFailedError) {
          yield* finalizePendingTransactionIfFailed(
            account.address,
            chainId,
            hash,
            step.type,
            'background_spawn',
            Date.now() - backgroundStartedAt,
          )
        }
      }
    })
    addTransactionBreadcrumb({ step, data: { txHash: hash }, status: 'complete' })
    return hash
  }

  const waitStartedAt = Date.now()
  recordLiquidityE2eDiagnostic('wait.receipt.started', buildLiquidityWaitReceiptE2eContext({
    stepType: step.type,
    hash,
    chainId,
  }))
  recordLiquidityE2eTraceIssue({
    severity: 'warn',
    code: LiquidityE2eIssueCode.WaitReceiptStarted,
    message: `Waiting for ${step.type} receipt`,
    context: buildLiquidityWaitReceiptE2eContext({ stepType: step.type, hash, chainId }),
  })

  function markWaitCompleted(source: LiquidityWaitReceiptSource): void {
    const context = buildLiquidityWaitReceiptE2eContext({
      stepType: step.type,
      hash,
      chainId,
      source,
      elapsedMs: Date.now() - waitStartedAt,
    })
    recordLiquidityE2eDiagnostic('wait.receipt.completed', context)
    recordLiquidityE2eTraceSpan({
      name: `${step.type} receipt`,
      op: 'liquidity.wait_receipt',
      durationMs: Date.now() - waitStartedAt,
      data: context,
    })
    recordLiquidityE2eTraceIssue({
      severity: 'warn',
      code: LiquidityE2eIssueCode.WaitReceiptCompleted,
      message: `${step.type} confirmed via ${source}`,
      context,
    })
  }

  function* awaitConfirmation() {
    // Prefer the submitting wallet TransactionResponse.wait when it works, but never let a flaky
    // provider.wait rejection abort Permit2 → mint (onFailure clears the LP step UI).
    // Always race a receipt waiter that can use same-origin `/api/rpc` (Anvil E2E).
    //
    // Production contract: race may ONLY settle on real confirmation.
    // Never return after wallet-wait error + short delay with `false` — that cancelled
    // waitForTransaction and advanced the saga without Confirmed (UI title never fires).
    if (!waitForConfirmations) {
      yield* call(waitForTransaction, hash, step, account.address, chainId)
      return
    }

    recordLiquidityE2eDiagnostic(
      'wait.receipt.race_started',
      buildLiquidityWaitReceiptE2eContext({
        stepType: step.type,
        hash,
        chainId,
        extra: { hasWalletWait: true },
      }),
    )

    const raceResult = yield* race({
      viaWalletOk: call(function* () {
        try {
          const receipt = yield* call(waitForConfirmations, 1)
          if (receipt && Number(receipt.status) === 0) {
            throw new TransactionStepFailedError({
              message: `${step.type} failed on-chain`,
              step,
            })
          }
          return 'ok' as const
        } catch (error) {
          if (error instanceof TransactionStepFailedError) {
            throw error
          }
          recordLiquidityE2eDiagnostic('wait.wallet_response_wait.error', {
            stepType: step.type,
            hash,
            chainId,
            message: error instanceof Error ? error.message : String(error),
          })
          // Park until cancelled when store/RPC wins — do not settle the race with a false success.
          yield* delay(86_400_000)
          return 'parked' as const
        }
      }),
      storeOrRpc: call(waitForTransaction, hash, step, account.address, chainId),
    })

    const raceWinner: 'wallet_response_wait' | 'store_or_rpc' =
      raceResult.viaWalletOk === 'ok' ? 'wallet_response_wait' : 'store_or_rpc'
    if (raceWinner === 'wallet_response_wait') {
      // Cancelling waitForTransaction skips its proxy finalize — still mark Redux Confirmed
      // so Activity popup titles update without relying only on the activity poller.
      // Compose via yield* (not call) — typed-redux-saga call overloads reject this helper shape.
      yield* finalizePendingTransactionIfNeeded(
        account.address,
        chainId,
        hash,
        step.type,
        'wallet_response_wait',
        Date.now() - waitStartedAt,
      )
      markWaitCompleted('wallet_response_wait')
    }
    const raceContext = buildLiquidityWaitReceiptE2eContext({
      stepType: step.type,
      hash,
      chainId,
      raceWinner,
      elapsedMs: Date.now() - waitStartedAt,
    })
    recordLiquidityE2eDiagnostic('wait.receipt.race_settled', raceContext)
    recordLiquidityE2eTraceIssue({
      severity: 'warn',
      code: LiquidityE2eIssueCode.WaitReceiptRaceSettled,
      message: `${step.type} wait race settled via ${raceWinner}`,
      context: raceContext,
    })
    recordLiquidityE2eTraceSpan({
      name: `${step.type} wait race`,
      op: 'liquidity.wait_race',
      durationMs: Date.now() - waitStartedAt,
      data: raceContext,
    })
  }

  try {
    if (ignoreInterrupt) {
      yield* call(awaitConfirmation)
    } else {
      const { interrupt }: { interrupt?: Action } = yield* race({
        transactionFinished: call(awaitConfirmation),
        interrupt: take(interruptTransactionFlow.type),
      })

      if (interrupt) {
        throw new HandledTransactionInterrupt('Transaction flow was interrupted')
      }
    }
  } catch (error) {
    if (!(error instanceof HandledTransactionInterrupt)) {
      recordLiquidityE2eTraceIssue({
        severity: 'error',
        code: LiquidityE2eIssueCode.WaitReceiptFailed,
        message: error instanceof Error ? error.message : String(error),
        context: buildLiquidityWaitReceiptE2eContext({
          stepType: step.type,
          hash,
          chainId,
          elapsedMs: Date.now() - waitStartedAt,
        }),
      })
    }
    throw error
  }

  addTransactionBreadcrumb({ step, data: { txHash: hash }, status: 'complete' })

  return hash
}

type SubmittedOnChainTx = VitalTxFields & {
  waitForConfirmations?: TransactionResponse['wait']
}

/** Submits a transaction and handles potential wallet errors */
function* submitTransaction(params: HandleOnChainStepParams): SagaGenerator<SubmittedOnChainTx> {
  const { account, step } = params
  const signer = yield* call(getSigner, account.address)

  try {
    // Use sendUncheckedTransaction (ethers UncheckedJsonRpcSigner semantics): only
    // eth_sendTransaction. JsonRpcSigner.sendTransaction polls eth_getTransactionByHash
    // with oncePoll and no timeout — under Playwright mock + /api/rpc that poll can hang
    // forever after Anvil already mined the approve (TokenApproval initiated, needsApproval
    // flips false, wait.receipt.started never fires). Confirmation belongs in
    // handleOnChainConfirmation's bounded waitForTransaction race.
    //
    // Do not follow with unbounded getTransaction population here — same hang class.
    const hash = (yield* call(
      [signer, 'sendUncheckedTransaction'],
      step.txRequest,
    )) as string
    const provider = signer.provider as Web3Provider
    const data = typeof step.txRequest.data === 'string' ? step.txRequest.data : '0x'
    const nonce =
      step.txRequest.nonce !== undefined && step.txRequest.nonce !== null
        ? Number(step.txRequest.nonce)
        : 0
    return {
      hash,
      data,
      nonce,
      waitForConfirmations: (confirmations?: number) =>
        provider.waitForTransaction(hash, confirmations ?? 1),
    }
  } catch (error) {
    if (error && typeof error === 'object' && 'transactionHash' in error) {
      return yield* recoverTransactionFromHash(error.transactionHash as `0x${string}`, step)
    }
    throw error
  }
}

/** Polls for transaction details when only hash is known */
function* recoverTransactionFromHash(
  hash: `0x${string}`,
  step: OnChainTransactionStep,
): SagaGenerator<VitalTxFields> {
  const transaction = yield* pollForTransaction(hash, step.txRequest.chainId)

  if (!transaction) {
    throw new TransactionStepFailedError({ message: `Transaction not found`, step })
  }

  return transformTransactionResponse(transaction)
}

/** Polls until transaction is found or timeout is reached */
function* pollForTransaction(hash: `0x${string}`, chainId: number) {
  const POLL_INTERVAL = 2_000
  const MAX_POLLING_TIME = isL2ChainId(chainId) ? 12_000 : 24_000
  let elapsed = 0

  while (elapsed < MAX_POLLING_TIME) {
    try {
      return yield* call(getTransaction, wagmiConfig, { chainId, hash })
    } catch {
      yield* delay(POLL_INTERVAL)
      elapsed += POLL_INTERVAL
    }
  }
  return null
}

/** Transforms a TransactionResponse or a Transaction into { hash: string; data: string; nonce: number } */
function transformTransactionResponse(response: TransactionResponse | Transaction): VitalTxFields {
  if ('data' in response) {
    return { hash: response.hash, data: response.data, nonce: response.nonce }
  }
  return { hash: response.hash, data: response.input, nonce: response.nonce }
}

interface HandlePermitStepParams
  extends Omit<HandleOnChainStepParams<Permit2TransactionStep>, 'info'> {}
export function* handlePermitTransactionStep(params: HandlePermitStepParams) {
  const { step } = params
  const info = getPermitTransactionInfo(step)
  return yield* call(handleOnChainStep, { ...params, info })
}

interface HandleApprovalStepParams
  extends Omit<
    HandleOnChainStepParams<TokenApprovalTransactionStep | TokenRevocationTransactionStep>,
    'info'
  > {}
export function* handleApprovalTransactionStep(params: HandleApprovalStepParams) {
  const { step } = params
  const info = getApprovalTransactionInfo(step)
  return yield* call(handleOnChainStep, {
    ...params,
    info,
    *onModification({ hash, data }: VitalTxFields) {
      const { isInsufficient, approvedAmount } = checkApprovalAmount(data, step)

      // Update state to reflect hte actual approval amount submitted on-chain
      yield* put(
        updateTransactionInfo({
          account: params.account.address,
          chainId: step.txRequest.chainId,
          hash,
          info: { ...info, amount: approvedAmount },
        }),
      )

      if (isInsufficient) {
        throw new ApprovalEditedInWalletError({ step })
      }
    },
  })
}

function getApprovalTransactionInfo(
  approvalStep:
    | TokenApprovalTransactionStep
    | TokenRevocationTransactionStep
    | Permit2TransactionStep,
): WebOnlyTransactionInfo {
  return {
    type: UniswapTransactionType.WebOnly,
    webType: WebTransactionType.APPROVAL,
    tokenAddress: approvalStep.token.address,
    spender: approvalStep.spender,
    amount: approvalStep.amount,
  }
}

function getPermitTransactionInfo(approvalStep: Permit2TransactionStep): WebOnlyTransactionInfo {
  return {
    type: UniswapTransactionType.WebOnly,
    webType: WebTransactionType.PERMIT,
    tokenAddress: approvalStep.token.address,
    spender: approvalStep.spender,
    amount: approvalStep.amount,
  }
}

function checkApprovalAmount(
  data: string,
  step: TokenApprovalTransactionStep | TokenRevocationTransactionStep,
) {
  const requiredAmount = BigInt(`0x${parseInt(step.amount, 10).toString(16)}`)
  const submitted = parseERC20ApproveCalldata(data)
  const approvedAmount = submitted.amount.toString(10)

  // Special case: for revoke tx's, the approval is insufficient if anything other than an empty approval was submitted on chain.
  if (step.type === TransactionStepType.TokenRevocationTransaction) {
    return { isInsufficient: submitted.amount !== BigInt(0), approvedAmount }
  }

  return { isInsufficient: submitted.amount < requiredAmount, approvedAmount }
}

function isRecentTx(tx: TransactionDetails) {
  const currentTime = Date.now()
  const failed = tx.status === TransactionStatus.Failed
  return !failed && currentTime - tx.addedTime < ms('30s') // 30s is an arbitrary upper limit to combat e.g. a duplicative approval to be included in tx steps, caused by polling intervals.
}

function* findDuplicativeTx(
  info: TransactionInfo,
  account: AccountMeta,
  chainId: number,
  allowDuplicativeTx?: boolean,
) {
  if (allowDuplicativeTx) {
    return undefined
  }

  const transactionMap =
    (yield* select(
      (state: InterfaceState) =>
        state.localWebTransactions[account.address]?.[chainId],
    )) ?? {}
  const transactionsForAccount = Object.values(transactionMap)

  // Check all pending and recent transactions
  return transactionsForAccount.find(
    (tx) => (isPendingTx(tx) || isRecentTx(tx)) && JSON.stringify(tx.info) === JSON.stringify(info),
  )
}

// Saga to wait for the specific action while asyncTask is running
export function* watchForInterruption(ignoreInterrupt = false) {
  if (ignoreInterrupt) {
    return { throwIfInterrupted: noop }
  }

  let wasInterrupted = false
  // In parallel to execution of the current step, we watch for an interrupt
  const watchForInterruptionTask = yield* fork(function* () {
    yield* take(interruptTransactionFlow.type)
    // If the `take` above returns, the interrupt action was dispatched.
    wasInterrupted = true
  })

  function* throwIfInterrupted() {
    // Wait for step to complete before checking if the flow was interrupted.
    if (wasInterrupted) {
      throw new HandledTransactionInterrupt('Transaction flow was interrupted')
    }

    yield* cancel(watchForInterruptionTask)
  }

  return { throwIfInterrupted }
}

/**
 * Ensure Redux status is Confirmed after an on-chain success observed outside the
 * Activity poller (proxy receipt probe / wallet TransactionResponse.wait).
 * Activity popup titles (`pool.createdPosition`) read Confirmed from local store.
 * Positional args keep typed-redux-saga `call` overload resolution aligned with peer helpers.
 */
function* finalizePendingTransactionIfNeeded(
  account: string,
  chainId: number,
  hash: string,
  stepType: string,
  source: LiquidityWaitReceiptSource,
  elapsedMs: number,
): SagaGenerator<void> {
  const hashLower = hash.toLowerCase()
  const byChain = yield* select(
    (state: InterfaceState) => state.localWebTransactions[account]?.[chainId],
  )
  const storeKey =
    byChain?.[hash] !== undefined
      ? hash
      : byChain?.[hashLower] !== undefined
        ? hashLower
        : Object.keys(byChain ?? {}).find((key) => key.toLowerCase() === hashLower)
  if (!storeKey || !byChain) {
    recordLiquidityE2eDiagnostic('wait.receipt.finalize_skip', {
      stepType,
      hash,
      reason: 'tx_missing_from_store',
      source,
    })
    return
  }
  const existing = byChain[storeKey] as TransactionDetails | undefined
  if (!existing || existing.status === TransactionStatus.Confirmed) {
    return
  }
  yield* put(
    finalizeTransaction({
      account,
      chainId,
      hash: storeKey,
      status: TransactionStatus.Confirmed,
      info: existing.info,
    }),
  )

  // Activity poller skips already-Confirmed txs — surface Confirmed toast + TTS analytics here
  // (same contract as `useOnActivityUpdate` / applyActivityUpdate).
  const displayType = getWebTransactionType(existing.info)
  const popupDismissalTime = isL2ChainId(chainId) ? L2_TXN_DISMISS_MS : DEFAULT_TXN_DISMISS_MS
  popupRegistry.removePopup(storeKey)
  if (displayType === WebTransactionType.BRIDGE && 'inputChainId' in existing.info) {
    const bridgeInfo = existing.info as { inputChainId?: number; outputChainId?: number }
    popupRegistry.addPopup(
      {
        type: PopupType.Bridge,
        inputChainId: bridgeInfo.inputChainId ?? chainId,
        outputChainId: bridgeInfo.outputChainId ?? chainId,
      },
      storeKey,
      popupDismissalTime,
    )
    logSwapFinalized(
      storeKey,
      existing.batchInfo?.batchId,
      bridgeInfo.inputChainId ?? chainId,
      bridgeInfo.outputChainId ?? chainId,
      {},
      TransactionStatus.Confirmed,
      WebTransactionType.BRIDGE,
    )
  } else {
    popupRegistry.addPopup(
      { type: PopupType.Transaction, hash: storeKey, chainId },
      storeKey,
      popupDismissalTime,
    )
    if (displayType === WebTransactionType.SWAP) {
      logSwapFinalized(
        storeKey,
        existing.batchInfo?.batchId,
        chainId,
        chainId,
        {},
        TransactionStatus.Confirmed,
        WebTransactionType.SWAP,
      )
    }
  }

  const context = buildLiquidityWaitReceiptE2eContext({
    stepType,
    hash: storeKey,
    chainId,
    source,
    elapsedMs,
  })
  recordLiquidityE2eDiagnostic('wait.receipt.finalize_dispatched', context)
  recordLiquidityE2eTraceIssue({
    severity: 'warn',
    code: LiquidityE2eIssueCode.WaitReceiptFinalizeDispatched,
    message: `${stepType} finalizeTransaction dispatched after ${source}`,
    context,
  })
}

/**
 * Mark Redux Failed + refresh ActivityPopup after on-chain revert observed outside the
 * activity poller (background spawn / proxy receipt probe). Mirrors finalizePendingTransactionIfNeeded.
 */
function* finalizePendingTransactionIfFailed(
  account: string,
  chainId: number,
  hash: string,
  stepType: string,
  source: LiquidityWaitReceiptSource,
  elapsedMs: number,
): SagaGenerator<void> {
  const hashLower = hash.toLowerCase()
  const byChain = yield* select(
    (state: InterfaceState) => state.localWebTransactions[account]?.[chainId],
  )
  const storeKey =
    byChain?.[hash] !== undefined
      ? hash
      : byChain?.[hashLower] !== undefined
        ? hashLower
        : Object.keys(byChain ?? {}).find((key) => key.toLowerCase() === hashLower)
  if (!storeKey || !byChain) {
    recordLiquidityE2eDiagnostic('wait.receipt.finalize_skip', {
      stepType,
      hash,
      reason: 'tx_missing_from_store',
      source,
      status: TransactionStatus.Failed,
    })
    return
  }
  const existing = byChain[storeKey] as TransactionDetails | undefined
  if (!existing || existing.status === TransactionStatus.Failed) {
    return
  }
  if (existing.status === TransactionStatus.Confirmed) {
    return
  }

  yield* put(
    finalizeTransaction({
      account,
      chainId,
      hash: storeKey,
      status: TransactionStatus.Failed,
      info: existing.info,
    }),
  )

  const displayType = getWebTransactionType(existing.info)
  const popupDismissalTime = isL2ChainId(chainId) ? L2_TXN_DISMISS_MS : DEFAULT_TXN_DISMISS_MS
  popupRegistry.removePopup(storeKey)
  popupRegistry.addPopup(
    { type: PopupType.Transaction, hash: storeKey, chainId },
    storeKey,
    popupDismissalTime,
  )
  if (displayType === WebTransactionType.SWAP) {
    logSwapFinalized(
      storeKey,
      existing.batchInfo?.batchId,
      chainId,
      chainId,
      {},
      TransactionStatus.Failed,
      WebTransactionType.SWAP,
    )
  }

  const context = buildLiquidityWaitReceiptE2eContext({
    stepType,
    hash: storeKey,
    chainId,
    source,
    elapsedMs,
    extra: { status: TransactionStatus.Failed },
  })
  recordLiquidityE2eDiagnostic('wait.receipt.finalize_dispatched', context)
  recordLiquidityE2eTraceIssue({
    severity: 'warn',
    code: LiquidityE2eIssueCode.WaitReceiptFinalizeDispatched,
    message: `${stepType} failed finalizeTransaction dispatched after ${source}`,
    context,
  })
}

/** Returns when a transaction is confirmed in local state. Throws an error if the transaction fails. */
function* waitForTransaction(
  hash: string,
  step: TransactionStep,
  account: string,
  chainId: number,
): SagaGenerator<void> {
  // Receipt poller can finalize before `take` is armed (idle Anvil / fast automine).
  // Also poll RPC directly so a missed Redux action / hash-case mismatch cannot hang Permit2 → mint.
  // Race the RPC read with idle wake — a hung eth_getTransactionReceipt must not stall the saga.
  const IDLE_WAKE_MS = 1_000
  const hashLower = hash.toLowerCase()
  const startedAt = Date.now()
  let lastProbeKey = ''
  let lastProbeLogAt = 0

  function complete(source: LiquidityWaitReceiptSource): void {
    const context = buildLiquidityWaitReceiptE2eContext({
      stepType: step.type,
      hash,
      chainId,
      source,
      elapsedMs: Date.now() - startedAt,
    })
    recordLiquidityE2eDiagnostic('wait.receipt.completed', context)
    recordLiquidityE2eTraceSpan({
      name: `${step.type} receipt`,
      op: 'liquidity.wait_receipt',
      durationMs: Date.now() - startedAt,
      data: context,
    })
    recordLiquidityE2eTraceIssue({
      severity: 'warn',
      code: LiquidityE2eIssueCode.WaitReceiptCompleted,
      message: `${step.type} confirmed via ${source}`,
      context,
    })
  }

  while (true) {
    const byChain = yield* select(
      (state: InterfaceState) => state.localWebTransactions[account]?.[chainId],
    )
    const existing = (
      byChain
        ? (byChain[hash] ??
            byChain[hashLower] ??
            Object.entries(byChain).find(([key]) => key.toLowerCase() === hashLower)?.[1])
        : undefined
    ) as TransactionDetails | undefined
    if (existing?.status === TransactionStatus.Confirmed) {
      complete('redux_store')
      return
    }
    if (existing?.status === TransactionStatus.Failed) {
      throw new TransactionStepFailedError({ message: `${step.type} failed on-chain`, step })
    }

    const { finalized, probe } = yield* race({
      finalized: take<ReturnType<typeof finalizeTransaction>>(finalizeTransaction.type),
      tick: delay(IDLE_WAKE_MS),
      probe: call(probeTransactionReceiptStatus, chainId, hash),
    })

    if (probe) {
      const probeKey = `${probe.status}:${probe.source}`
      const now = Date.now()
      if (probeKey !== lastProbeKey || now - lastProbeLogAt > 5_000) {
        lastProbeKey = probeKey
        lastProbeLogAt = now
        const probeContext = buildLiquidityWaitReceiptE2eContext({
          stepType: step.type,
          hash,
          chainId,
          probeStatus: probe.status,
          probeSource: probe.source,
          elapsedMs: now - startedAt,
          extra: {
            ...(probe.httpOk !== undefined ? { httpOk: probe.httpOk } : {}),
            ...(probe.rawStatus !== undefined ? { rawStatus: probe.rawStatus } : {}),
            ...(probe.errorMessage ? { errorMessage: probe.errorMessage } : {}),
          },
        })
        recordLiquidityE2eDiagnostic('wait.receipt.probe', probeContext)
        recordLiquidityE2eTraceIssue({
          severity: 'warn',
          code: LiquidityE2eIssueCode.WaitReceiptProbe,
          message: `${step.type} receipt probe ${probe.status} via ${probe.source}`,
          context: probeContext,
        })
        recordLiquidityE2eTraceSpan({
          name: `${step.type} receipt probe`,
          op: 'liquidity.wait_probe',
          durationMs: now - startedAt,
          data: probeContext,
        })
      }
      if (probe.status === 'success') {
        const receiptSource: LiquidityWaitReceiptSource =
          probe.source === 'wagmi_receipt' ? 'wagmi_receipt' : 'proxy_fetch'
        yield* finalizePendingTransactionIfNeeded(
          account,
          chainId,
          hash,
          step.type,
          receiptSource,
          Date.now() - startedAt,
        )
        complete(receiptSource)
        return
      }
      if (probe.status === 'reverted') {
        yield* finalizePendingTransactionIfFailed(
          account,
          chainId,
          hash,
          step.type,
          probe.source === 'wagmi_receipt' ? 'wagmi_receipt' : 'proxy_fetch',
          Date.now() - startedAt,
        )
        throw new TransactionStepFailedError({ message: `${step.type} failed on-chain`, step })
      }
    }

    if (!finalized) {
      continue
    }
    if (finalized.payload.hash.toLowerCase() !== hashLower) {
      continue
    }
    if (finalized.payload.status === TransactionStatus.Confirmed) {
      complete('finalize_action')
      return
    }
    throw new TransactionStepFailedError({ message: `${step.type} failed on-chain`, step })
  }
}

type ReceiptProbeResult = {
  status: 'success' | 'reverted' | 'pending'
  source: 'proxy_fetch' | 'wagmi_receipt' | 'proxy_error' | 'proxy_empty' | 'wagmi_timeout'
  httpOk?: boolean
  rawStatus?: string
  errorMessage?: string
}

/**
 * Prefer same-origin `/api/rpc` when available (Playwright E2E / CSP). Browser pages cannot
 * `fetch` Anvil on :8545; wagmi publicClient must not hang on that transport for receipt waits.
 */
function* probeTransactionReceiptStatus(
  chainId: number,
  hash: string,
): SagaGenerator<ReceiptProbeResult> {
  if (typeof fetch !== 'undefined') {
    try {
      const response: Response = yield* call(fetch, `/api/rpc?chainId=${chainId}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'eth_getTransactionReceipt',
          params: [hash],
        }),
      })
      if (response.ok) {
        const json: { result?: { status?: string | number } | null } = yield* call([response, 'json'])
        const status = json.result?.status
        const rawStatus = status === undefined || status === null ? undefined : String(status)
        if (status === '0x1' || status === 1 || status === 'success') {
          return { status: 'success', source: 'proxy_fetch', httpOk: true, rawStatus }
        }
        if (status === '0x0' || status === 0 || status === 'reverted') {
          return { status: 'reverted', source: 'proxy_fetch', httpOk: true, rawStatus }
        }
        return {
          status: 'pending',
          source: json.result == null ? 'proxy_empty' : 'proxy_fetch',
          httpOk: true,
          rawStatus,
        }
      }
      return {
        status: 'pending',
        source: 'proxy_error',
        httpOk: false,
        errorMessage: `http_${response.status}`,
      }
    } catch (error) {
      return {
        status: 'pending',
        source: 'proxy_error',
        errorMessage: error instanceof Error ? error.message : String(error),
      }
    }
  }

  try {
    const { receipt } = yield* race({
      receipt: call(getTransactionReceipt, wagmiConfig, {
        chainId,
        hash: hash as `0x${string}`,
      }),
      timeout: delay(500),
    })
    if (!receipt) {
      return { status: 'pending', source: 'wagmi_timeout' }
    }
    return {
      status: receipt.status === 'success' ? 'success' : 'reverted',
      source: 'wagmi_receipt',
    }
  } catch (error) {
    return {
      status: 'pending',
      source: 'wagmi_timeout',
      errorMessage: error instanceof Error ? error.message : String(error),
    }
  }
}

async function getProvider(): Promise<Web3Provider> {
  const client = await getConnectorClient(wagmiConfig)
  const provider = clientToProvider(client)

  if (!provider) {
    throw new UnexpectedTransactionStateError(`Failed to get provider during transaction flow`)
  }

  return provider
}

async function getSigner(account: string): Promise<JsonRpcSigner> {
  return (await getProvider()).getSigner(account)
}

type SwapInfo =
  | import('uniswap/src/features/transactions/types/transactionDetails').ExactInputSwapTransactionInfo
  | import('uniswap/src/features/transactions/types/transactionDetails').ExactOutputSwapTransactionInfo
export function getSwapTransactionInfo(
  trade: ClassicTrade | BridgeTrade,
): SwapInfo | import('uniswap/src/features/transactions/types/transactionDetails').BridgeTransactionInfo
export function getSwapTransactionInfo(trade: UniswapXTrade): SwapInfo & { isUniswapXOrder: true }
export function getSwapTransactionInfo(
  trade: ClassicTrade | BridgeTrade | UniswapXTrade,
): SwapInfo | import('uniswap/src/features/transactions/types/transactionDetails').BridgeTransactionInfo {
  if (trade.routing === Routing.BRIDGE) {
    return {
      type: UniswapTransactionType.Bridge,
      inputCurrencyId: currencyId(trade.inputAmount.currency),
      outputCurrencyId: currencyId(trade.outputAmount.currency),
      inputCurrencyAmountRaw: trade.inputAmount.quotient.toString(),
      outputCurrencyAmountRaw: trade.outputAmount.quotient.toString(),
      quoteId: trade.quote.requestId,
      depositConfirmed: false,
      inputChainId: trade.inputAmount.currency.chainId,
      outputChainId: trade.outputAmount.currency.chainId,
    }
  }

  const slippage = percentFromFloat(trade.slippageTolerance)
  const base = {
    type: UniswapTransactionType.Swap as const,
    inputCurrencyId: currencyId(trade.inputAmount.currency),
    outputCurrencyId: currencyId(trade.outputAmount.currency),
    ...(isExactInput(trade.tradeType)
      ? {
          tradeType: TradeType.EXACT_INPUT as const,
          inputCurrencyAmountRaw: trade.inputAmount.quotient.toString(),
          expectedOutputCurrencyAmountRaw: trade.outputAmount.quotient.toString(),
          minimumOutputCurrencyAmountRaw: trade.minimumAmountOut(slippage).quotient.toString(),
        }
      : {
          tradeType: TradeType.EXACT_OUTPUT as const,
          maximumInputCurrencyAmountRaw: trade.maximumAmountIn(slippage).quotient.toString(),
          outputCurrencyAmountRaw: trade.outputAmount.quotient.toString(),
          expectedInputCurrencyAmountRaw: trade.inputAmount.quotient.toString(),
        }),
  }
  return (isUniswapX(trade) ? { ...base, isUniswapXOrder: true as const } : base) as
    | (typeof base & { isUniswapXOrder?: true })
    | (typeof base & { isUniswapXOrder: true })
}

export function addTransactionBreadcrumb({
  step,
  data = {},
  status = 'initiated',
}: {
  step: TransactionStep
  data?: Record<string, unknown>
  status?: 'initiated' | 'complete' | 'in progress' | 'interrupted'
}) {
  getBrowserDatadogRum()?.addAction('Transaction Action', {
    message: `${step.type} ${status}`,
    step: step.type,
    level: 'info',
    data,
  })

  const context = buildLiquidityTxStepE2eContext({
    stepType: step.type,
    status,
    ...(typeof data.hash === 'string' ? { hash: data.hash } : {}),
    ...(typeof data.txHash === 'string' ? { hash: data.txHash } : {}),
  })
  recordLiquidityE2eDiagnostic(`tx.step.${step.type}.${status}`, context)
  recordLiquidityE2eTraceSpan({
    name: `${step.type} ${status}`,
    op: 'liquidity.step',
    durationMs: 0,
    data: context,
  })
  if (status === 'interrupted') {
    recordLiquidityE2eTraceIssue({
      severity: 'error',
      code: LiquidityE2eIssueCode.TxStep,
      message: `${step.type} interrupted`,
      context,
    })
  }
}
