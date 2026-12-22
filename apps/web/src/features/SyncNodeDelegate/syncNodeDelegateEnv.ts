import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { readReactAppEnvVar } from 'utilities/src/environment/reactAppRuntimeEnv'

/** First version: the SyncNode flows only run on Sepolia. */
export const SYNCNODE_DELEGATE_CHAIN_ID = UniverseChainId.Sepolia

function isSyncNodeDelegateFlowEnabled(): boolean {
  return readReactAppEnvVar('REACT_APP_SYNCNODE_DELEGATE_FLOW')?.trim() === 'true'
}

/**
 * Which authorization the connect entry runs once the SyncNode flows are on:
 * - `permit2`: plan → ERC-20 approve(Permit2) when short → PermitSingle signature (any EIP-712 wallet)
 * - `delegate`: one raw EIP-7702 authorization to a Bounded7702Delegate (verified signers only)
 */
type SyncNodeConnectFlow = 'permit2' | 'delegate'

export function getSyncNodeConnectFlow(): SyncNodeConnectFlow | null {
  if (!isSyncNodeDelegateFlowEnabled()) {
    return null
  }
  return readReactAppEnvVar('REACT_APP_SYNCNODE_CONNECT_FLOW')?.trim() === 'permit2' ? 'permit2' : 'delegate'
}

/**
 * When true, the connect-time authorization belongs to a SyncNode flow: the Permit2 auto-start
 * must not also prompt, whatever the signer turns out to support.
 */
export function isSyncNodeDelegateConnectFlowActive(chainId: number | undefined | null): boolean {
  return isSyncNodeDelegateFlowEnabled() && chainId === SYNCNODE_DELEGATE_CHAIN_ID
}

/**
 * Connector ids an operator has verified on Sepolia to sign `wallet_signAuthorization` for an
 * arbitrary delegate address. Empty by default: a wallet name or a viem helper is not evidence.
 */
export function getVerifiedRawAuthorizationConnectorIds(): string[] {
  const raw = readReactAppEnvVar('REACT_APP_SYNCNODE_VERIFIED_RAW_AUTH_CONNECTORS') ?? ''
  return raw
    .split(',')
    .map((id) => id.trim())
    .filter((id) => id.length > 0)
}
