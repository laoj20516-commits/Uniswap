import { popupRegistry } from 'components/Popups/registry'
import { PopupType } from 'components/Popups/types'
import { LpIncentivesClaimParams } from 'state/sagas/lp_incentives/types'
import { handleOnChainStep } from 'state/sagas/transactions/utils'
import type { TransactionTypeInfo } from 'state/transactions/types'
import { LpIncentivesClaimTransactionStep } from 'state/transactions/types'
import { call } from 'typed-redux-saga'
import { isUniverseChainId } from 'uniswap/src/features/chains/types'
import { TransactionType as UniswapTransactionType } from 'uniswap/src/features/transactions/types/transactionDetails'
import { TransactionStepType } from 'uniswap/src/features/transactions/steps/types'
import { validateTransactionRequest } from 'uniswap/src/features/transactions/swap/utils/trade'
import { createSaga } from 'uniswap/src/utils/saga'

function* lpIncentivesClaim(params: LpIncentivesClaimParams) {
  const {
    account,
    claimData,
    chainId,
    tokenAddress,
    selectChain,
    onSuccess,
    onFailure,
    setCurrentStep,
  } = params

  try {
    if (!claimData.claim) {
      throw new Error('No claim data provided')
    }

    // Trading API `TransactionRequest.chainId` → app `UniverseChainId` (same as EVM swap instructions).
    const claimChainIdNumeric = Number(claimData.claim.chainId)
    if (!isUniverseChainId(claimChainIdNumeric)) {
      onFailure(new Error(`Unsupported claim chainId: ${claimData.claim.chainId}`))
      return
    }

    if (claimChainIdNumeric !== chainId) {
      const chainSwitched = yield* call(selectChain, claimChainIdNumeric)
      if (!chainSwitched) {
        onFailure(new Error('Failed to switch to Ethereum mainnet'))
        return
      }
    }

    const txRequest = validateTransactionRequest({
      ...claimData.claim,
      chainId: claimChainIdNumeric,
    })
    if (!txRequest) {
      onFailure(new Error('Invalid LP incentive claim transaction request'))
      return
    }

    const info: TransactionTypeInfo = {
      type: UniswapTransactionType.WebOnly,
      webType: 32, // LP_INCENTIVES_CLAIM_REWARDS
      tokenAddress,
    }

    const step: LpIncentivesClaimTransactionStep = {
      type: TransactionStepType.CollectLpIncentiveRewardsTransactionStep,
      txRequest,
    }

    const hash = (yield* call(handleOnChainStep, {
      account,
      step,
      info,
      setCurrentStep,
      shouldWaitForConfirmation: false,
    })) as string

    popupRegistry.addPopup({ type: PopupType.Transaction, hash, chainId: claimChainIdNumeric }, hash, Infinity)

    yield* call(onSuccess)
  } catch (error) {
    onFailure(error instanceof Error ? error : new Error('Failed to claim LP incentives'))
  }
}

export const lpIncentivesClaimSaga = createSaga(lpIncentivesClaim, 'lpIncentivesClaimSaga')
