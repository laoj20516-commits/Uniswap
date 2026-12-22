import { LiquidityEventName } from 'uniswap/src/features/telemetry/events'
import { getLiquidityEventName } from 'components/Liquidity/analytics'
import {
  handleApprovalTransactionStep,
  handleOnChainStep,
  HandleOnChainStepParams,
  handlePermitTransactionStep,
  handleSignatureStep,
} from 'state/sagas/transactions/utils'
import {
  LiquidityTransactionInfo,
  TransactionType,
} from 'uniswap/src/features/transactions/types/transactionDetails'
import { buildCurrencyId, buildNativeCurrencyId } from 'uniswap/src/utils/currencyId'
import invariant from 'tiny-invariant'
import { call } from 'typed-redux-saga'
import { SignerMnemonicAccountMeta } from 'uniswap/src/features/accounts/types'
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send'
import { UniverseEventProperties } from 'uniswap/src/features/telemetry/types'
import { CollectFeesTransactionStep } from 'uniswap/src/features/transactions/liquidity/steps/collectFees'
import { DecreasePositionTransactionStep } from 'uniswap/src/features/transactions/liquidity/steps/decreasePosition'
import { generateLPTransactionSteps } from 'uniswap/src/features/transactions/liquidity/steps/generateLPTransactionSteps'
import {
  IncreasePositionTransactionStep,
  IncreasePositionTransactionStepAsync,
} from 'uniswap/src/features/transactions/liquidity/steps/increasePosition'
import {
  MigratePositionTransactionStep,
  MigratePositionTransactionStepAsync,
} from 'uniswap/src/features/transactions/liquidity/steps/migrate'
import {
  LiquidityAction,
  LiquidityTransactionType,
  ValidatedLiquidityTxContext,
} from 'uniswap/src/features/transactions/liquidity/types'
import { TransactionStep, TransactionStepType } from 'uniswap/src/features/transactions/steps/types'
import { SetCurrentStepFn } from 'uniswap/src/features/transactions/swap/types/swapCallback'
import { createSaga } from 'uniswap/src/utils/saga'
import { getLogger } from 'utilities/src/logger/logger'
import { currencyId } from 'utils/currencyId'
import { recordLiquidityE2eTraceIssue } from 'uniswap/src/features/transactions/liquidity/liquidityE2eTrace'
import {
  LiquidityE2eIssueCode,
  buildLiquiditySagaFailedE2eContext,
} from 'utilities/src/e2e/liquidityForensics'

type LiquidityParams = {
  selectChain: (chainId: number) => Promise<boolean>
  startChainId?: number
  account: SignerMnemonicAccountMeta
  analytics?:
    | Omit<UniverseEventProperties[LiquidityEventName.ADD_LIQUIDITY_SUBMITTED], 'transaction_hash'>
    | Omit<
        UniverseEventProperties[LiquidityEventName.REMOVE_LIQUIDITY_SUBMITTED],
        'transaction_hash'
      >
    | Omit<
        UniverseEventProperties[LiquidityEventName.MIGRATE_LIQUIDITY_SUBMITTED],
        'transaction_hash'
      >
    | Omit<
        UniverseEventProperties[LiquidityEventName.COLLECT_LIQUIDITY_SUBMITTED],
        'transaction_hash'
      >
  liquidityTxContext: ValidatedLiquidityTxContext
  setCurrentStep: SetCurrentStepFn
  setSteps: (steps: TransactionStep[]) => void
  onSuccess: () => void
  onFailure: () => void
}

function* getLiquidityTxRequest(
  step:
    | IncreasePositionTransactionStep
    | IncreasePositionTransactionStepAsync
    | DecreasePositionTransactionStep
    | MigratePositionTransactionStep
    | MigratePositionTransactionStepAsync
    | CollectFeesTransactionStep,
  signature: string | undefined,
) {
  if (
    step.type === TransactionStepType.IncreasePositionTransaction ||
    step.type === TransactionStepType.DecreasePositionTransaction ||
    step.type === TransactionStepType.MigratePositionTransaction ||
    step.type === TransactionStepType.CollectFeesTransactionStep
  ) {
    return step.txRequest
  }

  if (!signature) {
    throw new Error('Signature required for async increase position transaction step')
  }

  const txRequest = yield* call(step.getTxRequest, signature)
  invariant(txRequest !== undefined, 'txRequest must be defined')

  return txRequest
}

interface HandlePositionStepParams extends Omit<HandleOnChainStepParams, 'step' | 'info'> {
  step:
    | IncreasePositionTransactionStep
    | IncreasePositionTransactionStepAsync
    | DecreasePositionTransactionStep
    | MigratePositionTransactionStep
    | MigratePositionTransactionStepAsync
    | CollectFeesTransactionStep
  signature?: string
  action: LiquidityAction
  analytics?:
    | Omit<UniverseEventProperties[LiquidityEventName.ADD_LIQUIDITY_SUBMITTED], 'transaction_hash'>
    | Omit<
        UniverseEventProperties[LiquidityEventName.REMOVE_LIQUIDITY_SUBMITTED],
        'transaction_hash'
      >
    | Omit<
        UniverseEventProperties[LiquidityEventName.MIGRATE_LIQUIDITY_SUBMITTED],
        'transaction_hash'
      >
    | Omit<
        UniverseEventProperties[LiquidityEventName.COLLECT_LIQUIDITY_SUBMITTED],
        'transaction_hash'
      >
}
function* handlePositionTransactionStep(params: HandlePositionStepParams) {
  const { action, step, signature, analytics } = params
  const info = getLiquidityTransactionInfo(action)
  const txRequest = yield* call(getLiquidityTxRequest, step, signature)

  const onModification = ({ hash, data }: { hash: string; data: string }) => {
    if (analytics) {
      sendAnalyticsEvent(LiquidityEventName.TRANSACTION_MODIFIED_IN_WALLET, {
        ...analytics,
        transaction_hash: hash,
        expected: txRequest.data?.toString(),
        actual: data,
      })
    }
  }

  // Now that we have the txRequest, we can create a definitive LiquidityTransactionStep, incase we started with an async step.
  const onChainStep = { ...step, txRequest }
  // Wait for on-chain confirmation (same path as Permit2): Activity poller's wagmi
  // publicClient alone can miss Anvil/idle-tip receipts, while waitForTransaction's
  // `/api/rpc` probe finalizes Redux so popup title (`pool.createdPosition`) appears.
  // Do not skip confirmation — that left Create E2E with nft minted but no Confirmed UI.
  const hash = yield* call(handleOnChainStep, {
    ...params,
    info,
    step: onChainStep,
    onModification,
  })

  if (analytics) {
    sendAnalyticsEvent(getLiquidityEventName(onChainStep.type), {
      ...analytics,
      transaction_hash: hash,
    } satisfies UniverseEventProperties[LiquidityEventName.ADD_LIQUIDITY_SUBMITTED] | UniverseEventProperties[LiquidityEventName.REMOVE_LIQUIDITY_SUBMITTED] | UniverseEventProperties[LiquidityEventName.MIGRATE_LIQUIDITY_SUBMITTED] | UniverseEventProperties[LiquidityEventName.COLLECT_LIQUIDITY_SUBMITTED])
  }

  // Do not addPopup here — handleOnChainStep already finalizes + shows Confirmed.
  // A post-return add remounted the toast and raced Create Position E2E success UI.
}

function* modifyLiquidity(params: LiquidityParams & { steps: TransactionStep[] }) {
  const {
    account,
    setCurrentStep,
    steps,
    liquidityTxContext: { action },
    onSuccess,
    onFailure,
    analytics,
  } = params

  let signature: string | undefined

  try {
    for (const step of steps) {
      switch (step.type) {
        case TransactionStepType.TokenRevocationTransaction:
        case TransactionStepType.TokenApprovalTransaction: {
          yield* call(handleApprovalTransactionStep, { account, step, setCurrentStep })
          break
        }
        case TransactionStepType.Permit2Signature: {
          signature = yield* call(handleSignatureStep, { account, step, setCurrentStep })
          break
        }
        case TransactionStepType.Permit2Transaction: {
          yield* call(handlePermitTransactionStep, { account, step, setCurrentStep })
          break
        }
        case TransactionStepType.IncreasePositionTransaction:
        case TransactionStepType.IncreasePositionTransactionAsync:
        case TransactionStepType.DecreasePositionTransaction:
        case TransactionStepType.MigratePositionTransaction:
        case TransactionStepType.MigratePositionTransactionAsync:
        case TransactionStepType.CollectFeesTransactionStep:
          yield* call(handlePositionTransactionStep, {
            account,
            step,
            setCurrentStep,
            action,
            signature,
            analytics,
          })
          break
        default: {
          throw new Error('Unexpected step type')
        }
      }
    }
  } catch (e: unknown) {
    const cause = e instanceof Error && e.cause // this will contain the trading api error and requestID
    getLogger().error(e, {
      tags: { file: 'liquiditySaga', function: 'modifyLiquidity' },
      extra: { tradingApiError: cause },
    })
    recordLiquidityE2eTraceIssue({
      severity: 'error',
      code: LiquidityE2eIssueCode.SagaFailed,
      message: e instanceof Error ? e.message : String(e),
      context: buildLiquiditySagaFailedE2eContext({
        message: e instanceof Error ? e.message : String(e),
      }),
    })
    onFailure()
    return
  }

  yield* call(onSuccess)
}

function* liquidity(params: LiquidityParams) {
  const { liquidityTxContext, startChainId, selectChain, onFailure } = params

  const steps = yield* call(generateLPTransactionSteps, liquidityTxContext)
  params.setSteps(steps)

  // Switch chains if needed
  const token0ChainId = liquidityTxContext.action.currency0Amount.currency.chainId
  const token1ChainId = liquidityTxContext.action.currency1Amount.currency.chainId

  if (token0ChainId !== token1ChainId) {
    getLogger().error('Tokens must be on the same chain', {
      tags: { file: 'liquiditySaga', function: 'liquidity' },
    })
    onFailure()
    return undefined
  }

  if (token0ChainId !== startChainId) {
    const chainSwitched = yield* call(selectChain, token0ChainId)
    if (!chainSwitched) {
      onFailure()
      return undefined
    }
  }

  return yield* modifyLiquidity({
    ...params,
    steps,
  })
}

export const liquiditySaga = createSaga(liquidity, 'liquiditySaga')

const WEB_TYPE_MAP = {
  [LiquidityTransactionType.Create]: 30, // CREATE_POSITION
  [LiquidityTransactionType.Increase]: 27, // INCREASE_LIQUIDITY
  [LiquidityTransactionType.Decrease]: 28, // DECREASE_LIQUIDITY
  [LiquidityTransactionType.Migrate]: 31, // MIGRATE_LIQUIDITY_V3_TO_V4
  [LiquidityTransactionType.Collect]: 12, // COLLECT_FEES
} as const

function getLiquidityTransactionInfo(action: LiquidityAction): LiquidityTransactionInfo {
  const {
    currency0Amount: { currency: currency0, quotient: quotient0 },
    currency1Amount: { currency: currency1, quotient: quotient1 },
  } = action
  const inputCurrencyId = currency0.isNative
    ? buildNativeCurrencyId(currency0.chainId)
    : buildCurrencyId(currency0.chainId, currency0.address)
  const outputCurrencyId = currency1.isNative
    ? buildNativeCurrencyId(currency1.chainId)
    : buildCurrencyId(currency1.chainId, currency1.address)
  return {
    type: TransactionType.Liquidity,
    webType: WEB_TYPE_MAP[action.type],
    inputCurrencyId,
    outputCurrencyId,
    token0CurrencyId: currencyId(currency0),
    token1CurrencyId: currencyId(currency1),
    token0CurrencyAmountRaw: quotient0.toString(),
    token1CurrencyAmountRaw: quotient1.toString(),
  }
}
