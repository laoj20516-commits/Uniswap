import { ethers } from 'ethers'
import { useAtomValue } from 'jotai'
import React, { PropsWithChildren, useCallback, useEffect, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { UniswapProvider } from 'uniswap/src/contexts/UniswapContext'
import { useEnabledChainsWithConnector } from 'uniswap/src/features/chains/hooks/useEnabledChains'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import { pushNotification } from 'uniswap/src/features/notifications/slice'
import { AppNotificationType } from 'uniswap/src/features/notifications/types'
import { useSetActiveChainId } from 'uniswap/src/features/smartWallet/delegation/hooks/useSetActiveChainId'
import { MismatchContextProvider } from 'uniswap/src/features/smartWallet/mismatch/MismatchContext'
import { useHasAccountMismatchCallback } from 'uniswap/src/features/smartWallet/mismatch/hooks'
import { createHasMismatchUtil } from 'uniswap/src/features/smartWallet/mismatch/mismatch'
import { isPermit2MismatchDelegate } from 'uniswap/src/features/smartWallet/mismatch/permit2MismatchDelegates'
import { oneClickSwapOverrideDisabledAtom } from 'uniswap/src/features/transactions/components/settings/oneClickSwapOverrideAtom'
import { selectTransactionSettings } from 'uniswap/src/features/transactions/components/settings/selectors'
import { TransactionSettingKey } from 'uniswap/src/features/transactions/components/settings/slice'
import { useGetGeneratePermitAsTransaction } from 'uniswap/src/features/transactions/hooks/useGetGeneratePermitAsTransaction'
import { prepareSwapFormState } from 'uniswap/src/features/transactions/types/transactionState'
import { getLogger, logger } from 'utilities/src/logger/logger'
import { useEvent } from 'utilities/src/react/hooks'
import { useWalletNavigation } from 'wallet/src/contexts/WalletNavigationContext'
import { getDelegationService } from 'wallet/src/features/smartWallet/delegation'
import { useShowSwapNetworkNotification } from 'wallet/src/features/transactions/swap/hooks/useShowSwapNetworkNotification'
import { useProvider, useWalletSigners } from 'wallet/src/features/wallet/context'
import { useActiveAccount, useActiveSignerAccount } from 'wallet/src/features/wallet/hooks'

// Adapts useProvider to fit uniswap context requirement of returning undefined instead of null
function useWalletProvider(chainId: number): ethers.providers.JsonRpcProvider | undefined {
  return useProvider(chainId) ?? undefined
}

// Gets the signer for the active account
function useWalletSigner(): ethers.Signer | undefined {
  const account = useActiveSignerAccount()
  const signerManager = useWalletSigners()
  const [signer, setSigner] = useState<ethers.Signer | undefined>(undefined)
  useEffect(() => {
    setSigner(undefined) // clear signer if account changes

    if (!account) {
      return
    }

    signerManager
      .getSignerForAccount(account)
      .then(setSigner)
      .catch((error) =>
        logger.error(error, {
          tags: { file: 'WalletUniswapContext', function: 'useWalletSigner' },
        }),
      )
  }, [account, signerManager])

  return signer
}
export function WalletUniswapProvider({ children }: PropsWithChildren): JSX.Element {
  return (
    <MismatchContextWrapper>
      <WalletUniswapProviderInner>{children}</WalletUniswapProviderInner>
    </MismatchContextWrapper>
  )
}

// Abstracts wallet-specific transaction flow objects for usage in cross-platform flows in the `uniswap` package.
function WalletUniswapProviderInner({ children }: PropsWithChildren): JSX.Element {
  const account = useActiveAccount() ?? undefined
  const signer = useWalletSigner()
  const {
    navigateToTokenDetails,
    navigateToBuyOrReceiveWithEmptyWallet,
    navigateToFiatOnRamp,
    navigateToSwapFlow,
    navigateToSend,
    navigateToReceive,
    navigateToExternalProfile,
    navigateToNftCollection,
    handleShareToken,
    navigateToPoolDetails,
  } = useWalletNavigation()
  const showSwapNetworkNotification = useShowSwapNetworkNotification()
  const setActiveChainId = useSetActiveChainId()

  const onSwapChainsChanged = useEvent(
    ({ chainId, outputChainId }: { chainId: UniverseChainId; outputChainId?: UniverseChainId }) => {
      setActiveChainId(chainId)
      showSwapNetworkNotification({ chainId, outputChainId })
    },
  )

  const navigateToSwapFromCurrencyIds = useCallback(
    ({
      inputCurrencyId,
      outputCurrencyId,
    }: {
      inputCurrencyId?: string
      outputCurrencyId?: string
    }) => {
      const initialState = prepareSwapFormState({
        inputCurrencyId,
        outputCurrencyId,
        defaultChainId: UniverseChainId.Mainnet,
      })
      navigateToSwapFlow({ initialState })
    },
    [navigateToSwapFlow],
  )

  const appDispatch = useDispatch()
  const getHasMismatch = useHasAccountMismatchCallback()
  const isPermitMismatchUxEnabled = useFeatureFlag(FeatureFlags.EnablePermitMismatchUX)
  const getIsUniswapXSupported = useEvent((innerChainId?: UniverseChainId) => {
    if (isPermitMismatchUxEnabled) {
      return !getHasMismatch(innerChainId)
    }
    return true
  })
  const getGeneratePermitAsTransaction = useGetGeneratePermitAsTransaction()

  // UniswapX 不支持时（如账户 mismatch）：显示错误 toast，提示用户切换钱包或网络
  const handleOnPressUniswapXUnsupported = useEvent(() => {
    appDispatch(
      pushNotification({
        type: AppNotificationType.Error,
        errorMessage:
          'UniswapX is not supported for this wallet. Connect a compatible wallet or switch network.',
      }),
    )
  })

  const isBatchedSwapsFlagEnabled = useFeatureFlag(FeatureFlags.BatchedSwaps)
  // 移动端批量交易：feature 开启 + 用户开启 1-click + 链支持（override 来自 jotai atom，与 web 统一）
  const swapSettings = useSelector(selectTransactionSettings(TransactionSettingKey.Swap))
  const oneClickSwapOverrideDisabled = useAtomValue(oneClickSwapOverrideDisabledAtom)
  const isOneClickSwapEnabled =
    (swapSettings.oneClickSwapEnabled ?? true) && !oneClickSwapOverrideDisabled

  const ATOMIC_BATCHING_CHAIN_IDS: UniverseChainId[] = [
    UniverseChainId.Mainnet,
    UniverseChainId.ArbitrumOne,
    UniverseChainId.Base,
    UniverseChainId.Optimism,
    UniverseChainId.Polygon,
  ]
  const getCanBatchTransactions = useEvent((chainId?: UniverseChainId) => {
    return Boolean(
      isBatchedSwapsFlagEnabled &&
        isOneClickSwapEnabled &&
        chainId &&
        ATOMIC_BATCHING_CHAIN_IDS.includes(chainId),
    )
  })

  return (
    <UniswapProvider
      account={account}
      navigateToBuyOrReceiveWithEmptyWallet={navigateToBuyOrReceiveWithEmptyWallet}
      navigateToFiatOnRamp={navigateToFiatOnRamp}
      navigateToSwapFlow={navigateToSwapFromCurrencyIds}
      navigateToSendFlow={navigateToSend}
      navigateToReceive={navigateToReceive}
      navigateToTokenDetails={navigateToTokenDetails}
      navigateToPoolDetails={navigateToPoolDetails}
      navigateToExternalProfile={navigateToExternalProfile}
      navigateToNftCollection={navigateToNftCollection}
      handleShareToken={handleShareToken}
      signer={signer}
      useProviderHook={useWalletProvider}
      getIsUniswapXSupported={getIsUniswapXSupported}
      getGeneratePermitAsTransaction={getGeneratePermitAsTransaction}
      handleOnPressUniswapXUnsupported={handleOnPressUniswapXUnsupported}
      getCanBatchTransactions={getCanBatchTransactions}
      onSwapChainsChanged={onSwapChainsChanged}
    >
      {children}
    </UniswapProvider>
  )
}

/**
 * MismatchContextWrapper -- wraps the MismatchContextProvider with the active account and default chain id
 * @param children - the children to render
 * @returns the MismatchContextProvider with the active account and default chain id
 */
const MismatchContextWrapper = React.memo(function MismatchContextWrapper({
  children,
}: PropsWithChildren): JSX.Element {
  const account = useActiveAccount() ?? undefined
  const { defaultChainId, chains, isTestnetModeEnabled } = useEnabledChainsWithConnector()
  const mismatchCallback = useMismatchCallback()
  return (
    <MismatchContextProvider
      address={account?.address}
      chainId={defaultChainId}
      mismatchCallback={mismatchCallback}
      chains={chains}
      defaultChainId={defaultChainId}
      isTestnetModeEnabled={isTestnetModeEnabled}
      onHasAnyMismatch={() => {
        // todo: implement
      }}
    >
      <WalletDelegationActiveChainEffect defaultChainId={defaultChainId} />
      {children}
    </MismatchContextProvider>
  )
})

function WalletDelegationActiveChainEffect({
  defaultChainId,
}: {
  defaultChainId: UniverseChainId
}): null {
  const activeChainId = useSelector(
    (state: { delegation: { activeChainId?: number } }) => state.delegation.activeChainId,
  )
  const setActiveChainId = useSetActiveChainId()

  useEffect(() => {
    if (activeChainId === undefined) {
      setActiveChainId(defaultChainId)
    }
  }, [activeChainId, defaultChainId, setActiveChainId])

  return null
}

MismatchContextWrapper.displayName = 'MismatchContextWrapper'

function useMismatchCallback(): (input: {
  chainIds: number[]
  address: Address
}) => Promise<Record<string, boolean>> {
  return useEvent(
    async (input: { chainIds: number[]; address: Address }): Promise<Record<string, boolean>> =>
      createHasMismatchUtil({
        logger: getLogger(),
        // Mismatch detection must not write Redux; SoT is check_delegation sync only.
        delegationService: getDelegationService(),
        getIsAtomicBatchingSupported: async () => {
          // hardcoded to false for now
          return false
        },
        shouldTreatAsMismatch: isPermit2MismatchDelegate,
      })(input),
  )
}
