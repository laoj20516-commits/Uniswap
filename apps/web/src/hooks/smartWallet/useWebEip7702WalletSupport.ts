import { useAccount } from 'hooks/useAccount'
import { useMemo } from 'react'
import { useSelector } from 'react-redux'
import { isEip7702SigningSupportedByChainId } from 'state/walletCapabilities/lib/handleGetCapabilities'
import type { GetCapabilitiesResult } from 'state/walletCapabilities/lib/types'
import { CONNECTION_PROVIDER_IDS } from 'uniswap/src/constants/web3'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import { isEip7702SupportedChainId } from 'uniswap/src/features/smartWallet/eip7702/supportedChainIds'
import { GetCapabilitiesStatus } from 'state/walletCapabilities/types'
import { isAddress } from 'utilities/src/addresses'
import type { WalletClient } from 'viem'
import { useWalletClient } from 'wagmi'

type WebEip7702WalletSupport = {
  /** Wallet can sign EIP-7702 authorizations (wallet_signAuthorization / viem experimental). */
  supportsEip7702Signing: boolean
  /** True while wallet_getCapabilities is still running. */
  isCheckingSupport: boolean
  unsupportedReason?: string
}

export const WALLET_CONNECT_UNSUPPORTED_MESSAGE =
  'Smart wallet delegation on web requires a browser extension wallet (for example MetaMask). WalletConnect cannot sign EIP-7702 authorizations here.'

export const EIP7702_UNSUPPORTED_MESSAGE =
  'Your wallet does not support EIP-7702 authorization signing. Update MetaMask or connect with Uniswap Wallet extension.'

export function isWalletConnectConnector(connectorId: string | undefined): boolean {
  return (
    connectorId === CONNECTION_PROVIDER_IDS.WALLET_CONNECT_CONNECTOR_ID ||
    connectorId === CONNECTION_PROVIDER_IDS.UNISWAP_WALLET_CONNECT_CONNECTOR_ID
  )
}

export function isUniswapExtensionConnector(connectorId: string | undefined): boolean {
  return connectorId === CONNECTION_PROVIDER_IDS.UNISWAP_EXTENSION_RDNS
}

export function walletClientSupportsSignAuthorization(walletClient: WalletClient | undefined): boolean {
  if (!walletClient) {
    return false
  }
  const account = walletClient.account
  if (!account) {
    return false
  }
  if (
    ('signAuthorization' in account && typeof account.signAuthorization === 'function') ||
    ('experimental_signAuthorization' in account &&
      typeof account.experimental_signAuthorization === 'function')
  ) {
    return true
  }
  // viem attaches `client.signAuthorization` for all wallet clients; JSON-RPC wallets still
  // require `wallet_signAuthorization` on the provider — do not treat the viem helper as capability.
  return false
}

type ResolveWebEip7702WalletSupportInput = {
  chainId?: number
  address?: string
  connector?: { id?: string; type?: string }
  forceDisableCapabilities: boolean
  getCapabilitiesStatus: GetCapabilitiesStatus
  capabilitiesByChain: GetCapabilitiesResult
  walletClient?: WalletClient
}

/** Pure resolver for tests and hook; see Uniswap Smart Wallets (EIP-7702 delegation). */
export function resolveWebEip7702WalletSupport(input: ResolveWebEip7702WalletSupportInput): WebEip7702WalletSupport {
  const {
    chainId,
    address,
    connector,
    forceDisableCapabilities,
    getCapabilitiesStatus,
    capabilitiesByChain,
    walletClient,
  } = input

  if (chainId == null || !isEip7702SupportedChainId(chainId)) {
    return {
      supportsEip7702Signing: false,
      isCheckingSupport: false,
      unsupportedReason: 'Smart wallet is not supported on this network',
    }
  }
  if (!address) {
    return {
      supportsEip7702Signing: false,
      isCheckingSupport: false,
      unsupportedReason: 'Wallet is not connected',
    }
  }
  if (connector?.id === CONNECTION_PROVIDER_IDS.EMBEDDED_WALLET_CONNECTOR_ID) {
    return { supportsEip7702Signing: true, isCheckingSupport: false, unsupportedReason: undefined }
  }
  if (isUniswapExtensionConnector(connector?.id)) {
    return { supportsEip7702Signing: true, isCheckingSupport: false, unsupportedReason: undefined }
  }
  if (walletClientSupportsSignAuthorization(walletClient)) {
    return { supportsEip7702Signing: true, isCheckingSupport: false, unsupportedReason: undefined }
  }
  if (isWalletConnectConnector(connector?.id)) {
    return {
      supportsEip7702Signing: false,
      isCheckingSupport: false,
      unsupportedReason: WALLET_CONNECT_UNSUPPORTED_MESSAGE,
    }
  }
  if (
    !forceDisableCapabilities &&
    getCapabilitiesStatus === GetCapabilitiesStatus.Supported &&
    isEip7702SigningSupportedByChainId(capabilitiesByChain, chainId)
  ) {
    return { supportsEip7702Signing: true, isCheckingSupport: false, unsupportedReason: undefined }
  }

  if (getCapabilitiesStatus === GetCapabilitiesStatus.Unknown) {
    return { supportsEip7702Signing: false, isCheckingSupport: true, unsupportedReason: undefined }
  }
  return {
    supportsEip7702Signing: false,
    isCheckingSupport: false,
    unsupportedReason: EIP7702_UNSUPPORTED_MESSAGE,
  }
}

/**
 * Whether the connected injected wallet can enable EIP-7702 on the active chain.
 *
 * Detection order (production-aligned with upstream Uniswap):
 * 1. Allowlist: embedded wallet, Uniswap Extension, local `signAuthorization`
 * 2. `wallet_getCapabilities` EIP-7702 / signAuthorization capability (EIP-5792)
 * 3. Unknown capabilities → `isCheckingSupport` (transient); Unsupported → permanent message
 *
 * Never call `wallet_signAuthorization` as a capability probe. Signing-path errors are classified
 * via `classifyWalletSignAuthorizationRpcError` (`unsupported` | `supported` | `transient`).
 */
export function useWebEip7702WalletSupport(chainId: number | undefined): WebEip7702WalletSupport {
  const account = useAccount()
  const forceDisableCapabilities = useFeatureFlag(FeatureFlags.ForceDisableWalletGetCapabilities)
  const getCapabilitiesStatus = useSelector(
    (state: { walletCapabilities: { getCapabilitiesStatus: GetCapabilitiesStatus } }) =>
      state.walletCapabilities.getCapabilitiesStatus,
  )
  const capabilitiesByChain = useSelector(
    (state: { walletCapabilities: { byChain: GetCapabilitiesResult } }) => state.walletCapabilities.byChain,
  )
  const walletAccount = account.address ? isAddress(account.address) || undefined : undefined
  const { data: walletClient } = useWalletClient({ chainId, account: walletAccount })

  const resolverInput = useMemo(
    () => ({
      chainId,
      address: account.address,
      connector: account.connector,
      forceDisableCapabilities,
      getCapabilitiesStatus,
      capabilitiesByChain,
      walletClient,
    }),
    [
      account.address,
      account.connector,
      capabilitiesByChain,
      chainId,
      forceDisableCapabilities,
      getCapabilitiesStatus,
      walletClient,
    ],
  )

  return useMemo(() => resolveWebEip7702WalletSupport(resolverInput), [resolverInput])
}
