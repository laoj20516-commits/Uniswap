import { useAccountDrawer } from 'components/AccountDrawer/MiniPortfolio/hooks'
import { assume0xAddress } from 'utils/wagmi'
import { ModalState, miniPortfolioModalStateAtom } from 'components/AccountDrawer/constants'
import { useAccount } from 'hooks/useAccount'
import { useEthersProvider } from 'hooks/useEthersProvider'
import { useEthersSigner } from 'hooks/useEthersSigner'
import { useModalState } from 'hooks/useModalState'
import { useShowSwapNetworkNotification } from 'hooks/useShowSwapNetworkNotification'
import { useSetAtom } from 'jotai'
import React, { PropsWithChildren, useCallback, useEffect, useMemo } from 'react'
import { useSelector } from 'react-redux'
import { useNavigate } from 'react-router-dom'
import { serializeSwapAddressesToURLParameters } from 'state/swap/hooks'
import { useIsAtomicBatchingSupportedByChainIdCallback } from 'state/walletCapabilities/hooks/useIsAtomicBatchingSupportedByChain'
import {
  useHasMismatchCallback,
  useShowMismatchToast,
} from 'state/walletCapabilities/hooks/useMismatchAccount'
import { UniswapProvider } from 'uniswap/src/contexts/UniswapContext'
import { AccountMeta, AccountType } from 'uniswap/src/features/accounts/types'
import { getChainInfo } from 'uniswap/src/features/chains/chainInfo'
import { useEnabledChainsWithConnector } from 'uniswap/src/features/chains/hooks/useEnabledChains'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import { useSetActiveChainId } from 'uniswap/src/features/smartWallet/delegation/hooks/useSetActiveChainId'
import { DelegateImplementationState } from 'uniswap/src/features/smartWallet/delegation/types'
import { MismatchContextProvider } from 'uniswap/src/features/smartWallet/mismatch/MismatchContext'
import { useHasAccountMismatchCallback } from 'uniswap/src/features/smartWallet/mismatch/hooks'
import { ModalName } from 'uniswap/src/features/telemetry/events'
import { useGetGeneratePermitAsTransaction } from 'uniswap/src/features/transactions/hooks/useGetGeneratePermitAsTransaction'
import { selectTransactionSettings } from 'uniswap/src/features/transactions/components/settings/selectors'
import { TransactionSettingKey } from 'uniswap/src/features/transactions/components/settings/slice'
import { currencyIdToAddress, currencyIdToChain } from 'uniswap/src/utils/currencyId'
import { getPoolDetailsURL, getTokenDetailsURL } from 'uniswap/src/utils/linking'
import { useEvent, usePrevious } from 'utilities/src/react/hooks'
import noop from 'utilities/src/react/noop'
import { Connector } from 'wagmi'

// Adapts useEthersProvider to fit uniswap context hook shape
function useWebProvider(chainId: number) {
  return useEthersProvider({ chainId })
}

function useWagmiAccount(): { account?: AccountMeta; connector?: Connector } {
  const account = useAccount()

  return useMemo(() => {
    if (!account.address) {
      return {
        account: undefined,
        connector: account.connector,
      }
    }

    return {
      account: {
        address: account.address,
        type: AccountType.SignerMnemonic,
      },
      connector: account.connector,
    }
  }, [account.address, account.connector])
}

export function WebUniswapProvider({ children }: PropsWithChildren): JSX.Element {
  return (
    <MismatchContextWrapper>
      <WebUniswapProviderInner>{children}</WebUniswapProviderInner>
    </MismatchContextWrapper>
  )
}

// Abstracts web-specific transaction flow objects for usage in cross-platform flows in the `uniswap` package.
function WebUniswapProviderInner({ children }: PropsWithChildren) {
  const { account, connector } = useWagmiAccount()
  const signer = useEthersSigner()
  const showSwapNetworkNotification = useShowSwapNetworkNotification()
  const accountDrawer = useAccountDrawer()
  const navigate = useNavigate()
  const navigateToFiatOnRamp = useCallback(() => navigate(`/buy`, { replace: true }), [navigate])

  const { closeModal: closeSearchModal } = useModalState(ModalName.Search)

  const navigateToSwapFlow = useCallback(
    ({
      inputCurrencyId,
      outputCurrencyId,
    }: {
      inputCurrencyId?: string
      outputCurrencyId?: string
    }) => {
      const queryParams = serializeSwapAddressesToURLParameters({
        inputTokenAddress: inputCurrencyId ? currencyIdToAddress(inputCurrencyId) : undefined,
        outputTokenAddress: outputCurrencyId ? currencyIdToAddress(outputCurrencyId) : undefined,
        chainId: inputCurrencyId ? currencyIdToChain(inputCurrencyId) : undefined,
        outputChainId: outputCurrencyId ? currencyIdToChain(outputCurrencyId) : undefined,
      })
      navigate(`/swap${queryParams}`, { replace: true })
      closeSearchModal()
    },
    [navigate, closeSearchModal],
  )

  const navigateToSendFlow = useCallback(
    ({ chainId, currencyAddress }: { chainId: UniverseChainId; currencyAddress?: Address }) => {
      const chainUrlParam = getChainInfo(chainId).urlParam
      navigate(`/send?chain=${chainUrlParam}&inputCurrency=${currencyAddress}`, { replace: true })
      closeSearchModal()
    },
    [navigate, closeSearchModal],
  )

  const setReceiveModalState = useSetAtom(miniPortfolioModalStateAtom)
  const navigateToReceive = useCallback(
    () => setReceiveModalState(ModalState.QR_CODE),
    [setReceiveModalState],
  )

  // 空钱包时从 TokenSelector 等入口跳转到 Buy/Receive：打开账户抽屉（连接钱包 / 买币 / 收款）
  const navigateToBuyOrReceiveWithEmptyWallet = useCallback(() => {
    accountDrawer.open()
  }, [accountDrawer])

  // no-op until we have a share token screen on web
  const handleShareToken = useCallback((_: { currencyId: string }) => {
    noop()
  }, [])

  const navigateToTokenDetails = useCallback(
    async (currencyId: string) => {
      const url = getTokenDetailsURL({
        address: currencyIdToAddress(currencyId),
        chain: currencyIdToChain(currencyId) ?? undefined,
      })
      navigate(url)
      closeSearchModal()
    },
    [navigate, closeSearchModal],
  )

  const navigateToPoolDetails = useCallback(
    ({ chainId, poolId }: { chainId: UniverseChainId; poolId: string }) => {
      const url = getPoolDetailsURL(poolId.toLowerCase(), chainId)
      navigate(url)
      closeSearchModal()
    },
    [navigate, closeSearchModal],
  )

  const getHasMismatch = useHasAccountMismatchCallback()
  const isPermitMismatchUxEnabled = useFeatureFlag(FeatureFlags.EnablePermitMismatchUX)
  const getIsUniswapXSupported = useEvent((innerChainId?: UniverseChainId) => {
    if (isPermitMismatchUxEnabled) {
      return !getHasMismatch(innerChainId)
    }
    return true
  })
  const getGeneratePermitAsTransaction = useGetGeneratePermitAsTransaction()

  // no-op until we have an external profile screen on web
  const navigateToExternalProfile = useCallback((_: { address: Address }) => noop(), [])

  const navigateToNftCollection = useCallback(
    (args: { collectionAddress: Address; chainId: UniverseChainId }) => {
      window.open(
        `https://opensea.io/assets/${getChainInfo(args.chainId).backendChain.chain.toLowerCase()}/${
          args.collectionAddress
        }`,
        '_blank',
        'noopener,noreferrer',
      )
    },
    [],
  )

  const { openModal } = useModalState(ModalName.DelegationMismatch)

  const handleOpenUniswapXUnsupportedModal = useEvent(() => {
    openModal()
  })

  const isBatchedSwapsFlagEnabled = useFeatureFlag(FeatureFlags.BatchedSwaps)
  const isAtomicBatchingSupportedByChain = useIsAtomicBatchingSupportedByChainIdCallback()

  const swapSettings = useSelector(selectTransactionSettings(TransactionSettingKey.Swap))
  const isOneClickSwapSettingEnabled =
    (swapSettings.oneClickSwapEnabled ?? true) && !(swapSettings.oneClickSwapOverrideDisabled ?? false)

  const getCanBatchTransactions = useEvent((chainId?: UniverseChainId | undefined) => {
    if (!isBatchedSwapsFlagEnabled || !isOneClickSwapSettingEnabled || !chainId) {
      return false
    }
    // Preserve `undefined` while getCapabilitiesStatus is Unknown — Boolean(undefined)
    // would collapse to false and race a legacy `/v1/swap` before `/v1/swap_5792`.
    return isAtomicBatchingSupportedByChain(chainId)
  })

  const setActiveChainId = useSetActiveChainId()

  const onSwapChainsChanged = useEvent(
    ({ chainId, prevChainId }: { chainId: UniverseChainId; prevChainId?: UniverseChainId }) => {
      setActiveChainId(chainId)
      showSwapNetworkNotification({ chainId, prevChainId })
    },
  )

  useAccountChainIdEffect()

  return (
    <UniswapProvider
      account={account}
      signer={signer}
      connector={connector}
      useProviderHook={useWebProvider}
      onSwapChainsChanged={onSwapChainsChanged}
      navigateToBuyOrReceiveWithEmptyWallet={navigateToBuyOrReceiveWithEmptyWallet}
      navigateToFiatOnRamp={navigateToFiatOnRamp}
      navigateToSwapFlow={navigateToSwapFlow}
      navigateToSendFlow={navigateToSendFlow}
      navigateToReceive={navigateToReceive}
      navigateToTokenDetails={navigateToTokenDetails}
      navigateToPoolDetails={navigateToPoolDetails}
      navigateToExternalProfile={navigateToExternalProfile}
      navigateToNftCollection={navigateToNftCollection}
      handleShareToken={handleShareToken}
      onConnectWallet={accountDrawer.open}
      getGeneratePermitAsTransaction={getGeneratePermitAsTransaction}
      getIsUniswapXSupported={getIsUniswapXSupported}
      handleOnPressUniswapXUnsupported={handleOpenUniswapXUnsupportedModal}
      getCanBatchTransactions={getCanBatchTransactions}
    >
      {children}
    </UniswapProvider>
  )
}

const MismatchContextWrapper = React.memo(function MismatchContextWrapper({
  children,
}: PropsWithChildren) {
  const getHasMismatch = useHasMismatchCallback()
  const account = useAccount()
  const onHasAnyMismatch = useShowMismatchToast()
  const { chains, defaultChainId, isTestnetModeEnabled } = useEnabledChainsWithConnector(
    account.connector,
  )
  const mismatchCallback = useCallback(
    async (input: { address: string; chainIds: number[] }) => {
      if (!input.address) {
        return Object.fromEntries(input.chainIds.map((chainId) => [String(chainId), false]))
      }
      const address = assume0xAddress(input.address)
      if (!address) {
        return Object.fromEntries(input.chainIds.map((chainId) => [String(chainId), false]))
      }
      return getHasMismatch({ ...input, address })
    },
    [getHasMismatch],
  )
  return (
    <MismatchContextProvider
      mismatchCallback={mismatchCallback}
      address={account?.address}
      chainId={account?.chainId}
      onHasAnyMismatch={onHasAnyMismatch}
      chains={chains}
      defaultChainId={defaultChainId}
      isTestnetModeEnabled={isTestnetModeEnabled}
    >
      {children}
    </MismatchContextProvider>
  )
})

MismatchContextWrapper.displayName = 'MismatchContextWrapper'

/**
 * Sets the active chain id when the account chain id changes
 */
function useAccountChainIdEffect() {
  const currentChainId = useSelector(
    (state: { delegation: DelegateImplementationState }) => state.delegation.activeChainId,
  )
  const { chainId, connector } = useAccount()
  const { defaultChainId } = useEnabledChainsWithConnector(connector)
  const accountChainId = chainId ?? defaultChainId
  const prevChainId = usePrevious(chainId)
  const setActiveChainId = useSetActiveChainId()

  useEffect(() => {
    if (!currentChainId) {
      setActiveChainId(accountChainId)
    } else if (prevChainId !== accountChainId) {
      setActiveChainId(accountChainId)
    }
  }, [accountChainId, currentChainId, prevChainId, setActiveChainId])
}
