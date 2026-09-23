import { Web3Provider as EthersWeb3Provider, ExternalProvider } from '@ethersproject/providers'
import {
  CustomUserProperties,
  InterfaceEventName,
  WalletConnectionResult,
} from 'uniswap/src/features/telemetry/events'
import { CypressHardhatAutoConnect } from 'components/Web3Provider/CypressHardhatAutoConnect'
import { PlaywrightMockWalletAutoConnect } from 'components/Web3Provider/PlaywrightMockWalletAutoConnect'
import { PlaywrightWagmiDiagnosticsBridge } from 'components/Web3Provider/PlaywrightWagmiDiagnosticsBridge'
import { PlaywrightE2eTraceBridge } from 'tracing/PlaywrightE2eTraceBridge'
import {
  UNISWAP_EXTENSION_CONNECTOR_NAME,
  recentConnectorIdAtom,
  useRecentConnectorId,
} from 'components/Web3Provider/constants'
import { wagmiConfig } from 'components/Web3Provider/wagmiConfig'
import { walletTypeToAmplitudeWalletType } from 'components/Web3Provider/walletConnect'
import { getConnectorsToReconnect, settleMountReconnect } from 'connection/mountReconnect'
import { RPC_PROVIDERS } from 'constants/providers'
import { useAccount } from 'hooks/useAccount'
import { useEthersWeb3Provider } from 'hooks/useEthersProvider'
import usePrevious from 'hooks/usePrevious'
import { useSetAtom } from 'jotai'
import { ReactNode, useEffect } from 'react'
import { useLocation } from 'react-router-dom'

import { useSyncWalletDelegationStateEffect } from 'state/wallets/useSyncWalletDelegationStateEffect'
import { useWalletCapabilitiesStateEffect } from 'state/walletCapabilities/hooks/useWalletCapabilitiesStateEffect'
import { useConnectedWallets } from 'state/wallets/hooks'
import { CONVERSION_EVENTS } from 'uniswap/src/data/rest/conversionTracking/constants'
import { useConversionTracking } from 'uniswap/src/data/rest/conversionTracking/useConversionTracking'
import { useIsSupportedChainId } from 'uniswap/src/features/chains/hooks/useSupportedChainId'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send'
import { setUserProperty } from 'uniswap/src/features/telemetry/user'
import { isTestEnv, isUnitTestEnv } from 'utilities/src/environment/env'
import { getLogger } from 'utilities/src/logger/logger'
import { useTrace } from 'utilities/src/telemetry/trace/TraceContext'
import { isIFramed } from 'utils/isIFramed'
import { getCurrentPageFromLocation } from 'utils/urlRoutes'
import { WalletType, getWalletMeta } from 'utils/walletMeta'
import { WagmiProvider, useAccount as useAccountWagmi } from 'wagmi'
import { reconnect } from 'wagmi/actions'

export default function Web3Provider({ children }: { children: ReactNode }) {
  getLogger().debug('Web3Provider', 'Web3Provider', 'rendered, children:', children)

  return (
    // reconnectOnMount would reconnect any connector whose isAuthorized() probe passes (INFRA-2902);
    // drive reconnection ourselves — see IntentionalEvmReconnect (Uniswap interface createWeb3Provider).
    <WagmiProvider config={wagmiConfig} reconnectOnMount={false}>
      {!isTestEnv() && <IntentionalEvmReconnect config={wagmiConfig} />}
      <CypressHardhatAutoConnect />
      <PlaywrightMockWalletAutoConnect />
      <PlaywrightWagmiDiagnosticsBridge />
      <PlaywrightE2eTraceBridge />
      {children}
    </WagmiProvider>
  )
}

/** Reconnects only the connectors we intentionally want restored on mount (see getConnectorsToReconnect). */
function IntentionalEvmReconnect({ config }: { config: typeof wagmiConfig }): null {
  const recentConnectorId = useRecentConnectorId()
  useEffect(() => {
    const connectors = getConnectorsToReconnect({
      recentConnectorId,
      isIframe: isIFramed(),
      connectors: config.connectors,
    })
    if (connectors.length === 0) {
      settleMountReconnect()
      return
    }
    reconnect(config, { connectors })
      .catch((error: unknown) => {
        getLogger().warn('Web3Provider', 'IntentionalEvmReconnect', 'Mount reconnect failed', { error })
      })
      .finally(settleMountReconnect)
    // Run once on mount; recentConnectorId is rewritten after a successful reconnect and must not retrigger this.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run-once on mount (upstream parity)
  }, [])
  return null
}

/** A component to run hooks under the Web3ReactProvider context. */
export function Web3ProviderUpdater() {
  const account = useAccount()
  const provider = useEthersWeb3Provider()

  const isSupportedChain = useIsSupportedChainId(account.chainId)
  const { connector } = useAccount()
  const { pathname } = useLocation()
  const currentPage = getCurrentPageFromLocation(pathname)
  const analyticsContext = useTrace()
  const networkProvider =
    isSupportedChain && account.chainId ? RPC_PROVIDERS[account.chainId] : undefined
  const { trackConversions } = useConversionTracking()

  const updateRecentConnectorId = useSetAtom(recentConnectorIdAtom)
  useEffect(() => {
    if (connector) {
      updateRecentConnectorId(connector.id)
    }
  }, [connector, updateRecentConnectorId])

  // Trace RPC calls (for debugging).
  const shouldTrace = useFeatureFlag(FeatureFlags.TraceJsonRpc)
  useEffect(() => {
    if (shouldTrace) {
      provider?.on('debug', trace)
      if (provider !== networkProvider) {
        networkProvider?.on('debug', trace)
      }
    }
    return () => {
      provider?.off('debug', trace)
      networkProvider?.off('debug', trace)
    }
  }, [analyticsContext, networkProvider, provider, shouldTrace])

  const accountWagmiChainId = useAccountWagmi().chainId // Direct using wagmi's account hook so we can log analytics for the user's wallet's chainId even if user is connected to unsupported chain
  const previousConnectedChainId = usePrevious(
    account.isConnected ? accountWagmiChainId : undefined,
  )
  useEffect(() => {
    const chainChanged =
      previousConnectedChainId && previousConnectedChainId !== accountWagmiChainId
    if (chainChanged) {
      if (account.address && accountWagmiChainId) {
        // Should also update user property for chain_id when user switches chains
        setUserProperty(CustomUserProperties.CHAIN_ID, accountWagmiChainId)
        setUserProperty(CustomUserProperties.ALL_WALLET_CHAIN_IDS, accountWagmiChainId, true)
      }

      sendAnalyticsEvent(InterfaceEventName.CHAIN_CHANGED, {
        result: WalletConnectionResult.SUCCEEDED,
        wallet_address: account.address,
        wallet_type: walletTypeToAmplitudeWalletType(connector?.type),
        chain_id: accountWagmiChainId,
        previousConnectedChainId,
        page: currentPage,
      })
    }
  }, [account.address, accountWagmiChainId, connector?.type, currentPage, previousConnectedChainId])

  // Send analytics events when the active account changes.
  const previousAccount = usePrevious(account.address)
  const [connectedWallets, addConnectedWallet] = useConnectedWallets()
  useEffect(() => {
    // User properties *must* be set before sending corresponding event properties,
    // so that the event contains the correct and up-to-date user properties.
    if (account.address && account.address !== previousAccount) {
      const walletName = connector?.name ?? 'Network'
      const amplitudeWalletType = walletTypeToAmplitudeWalletType(connector?.type)
      const peerWalletAgent = provider ? getWalletMeta(provider)?.agent : undefined

      const isReconnect = connectedWallets.some(
        (wallet) => wallet.account === account.address && wallet.walletName === walletName,
      )

      provider
        ?.send('web3_clientVersion', [])
        .then((clientVersion) => {
          setUserProperty(CustomUserProperties.WALLET_VERSION, clientVersion)
        })
        .catch((error) => {
          getLogger().warn('Web3Provider', 'Updater', 'Failed to get client version', error)
        })

      if (accountWagmiChainId) {
        setUserProperty(CustomUserProperties.CHAIN_ID, accountWagmiChainId)
        setUserProperty(CustomUserProperties.ALL_WALLET_CHAIN_IDS, accountWagmiChainId, true)
      }

      setUserProperty(CustomUserProperties.WALLET_ADDRESS, account.address)
      setUserProperty(CustomUserProperties.ALL_WALLET_ADDRESSES_CONNECTED, account.address, true)

      setUserProperty(CustomUserProperties.WALLET_TYPE, amplitudeWalletType)

      const walletConnectedProperties = {
        result: WalletConnectionResult.SUCCEEDED,
        wallet_address: account.address,
        wallet_name: walletName,
        wallet_type: amplitudeWalletType,
        is_reconnect: isReconnect,
        peer_wallet_agent: peerWalletAgent,
        page: currentPage,
      }

      if (connector?.name === WalletType.WALLET_CONNECT) {
        connector
          ?.getProvider()
          .then((externalProvider) => {
            const provider = externalProvider as ExternalProvider
            // Lookup metadata from the wallet connect external provider
            const meta = getWalletMeta(new EthersWeb3Provider(provider))
            const name = meta?.name ?? walletName
            const agent = meta?.agent ?? peerWalletAgent

            setUserProperty(CustomUserProperties.WALLET_NAME, name)
            setUserProperty(CustomUserProperties.PEER_WALLET_AGENT, agent ?? '')
            sendAnalyticsEvent(InterfaceEventName.WALLET_CONNECTED, {
              ...walletConnectedProperties,
              wallet_name: name,
              peer_wallet_agent: agent,
            })
          })
          .catch((error) => {
            getLogger().warn('Web3Provider', 'Updater', 'Failed to get wallet connect metadata', error)
          })
      } else {
        setUserProperty(CustomUserProperties.WALLET_NAME, walletName)
        setUserProperty(CustomUserProperties.PEER_WALLET_AGENT, peerWalletAgent ?? '')
        sendAnalyticsEvent(InterfaceEventName.WALLET_CONNECTED, walletConnectedProperties)
      }

      if (walletName === UNISWAP_EXTENSION_CONNECTOR_NAME) {
        trackConversions(CONVERSION_EVENTS.Extension.Downloaded)
      }

      trackConversions(CONVERSION_EVENTS.Web.WalletConnected)

      addConnectedWallet({ account: account.address, walletName })
    }
  }, [
    account.address,
    accountWagmiChainId,
    addConnectedWallet,
    connectedWallets,
    connector,
    currentPage,
    previousAccount,
    provider,
    trackConversions,
  ])

  return null
}

function trace(event: { request?: { method: string; id: string; params: unknown } }) {
  if (!event?.request) {
    return
  }
  const { method, id, params } = event.request
  getLogger().debug('Web3Provider', 'provider', 'trace', { method, id, params })
}

/**
 * WalletCapabilitiesEffectsInner -- handles the effects related to wallet capabilities
 * @returns null
 */
const WalletCapabilitiesEffectsInner: React.FC = () => {
  // get the wallet capabilities for the current account on connect (and reset on disconnect)
  useWalletCapabilitiesStateEffect()
  useSyncWalletDelegationStateEffect()

  return null
}

// Skip wallet capabilities / delegation sync only in Jest/Cypress — Playwright must run the
// production path so mock wallets can advertise EIP-5792/7702 and sync check_delegation.
export const WalletCapabilitiesEffects: React.FC = isUnitTestEnv()
  ? () => null
  : WalletCapabilitiesEffectsInner
