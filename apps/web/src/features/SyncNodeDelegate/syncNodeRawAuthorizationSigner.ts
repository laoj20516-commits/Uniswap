import {
  isLocalSignAuthorizationAccount,
  normalizeSignedAuthorization,
} from 'uniswap/src/features/smartWallet/eip7702/authorization'
import {
  isWalletSignAuthorizationUnavailableError,
  performWalletJsonRpc,
} from 'uniswap/src/features/smartWallet/eip7702/walletSignAuthorizationRpc'
import { SYNCNODE_DELEGATE_CHAIN_ID } from 'features/SyncNodeDelegate/syncNodeDelegateEnv'
import { getAddress, isAddressEqual, type Account, type Address, type Hex, type WalletClient } from 'viem'
import { recoverAuthorizationAddress } from 'viem/experimental'

/** The exact authorization fields `delegate-plan` asks the owner to sign. */
export type SyncNodeAuthorizationRequest = { chainId: number; address: Address; nonce: number }

export type SyncNodeSignedAuthorization = SyncNodeAuthorizationRequest & { r: Hex; s: Hex; yParity: number }

type SyncNodeSignerKind = 'localAccount' | 'verifiedWalletRpc'

export type SyncNodeSignerUnsupportedReason = 'wrongChain' | 'noWallet' | 'unverifiedSigner'

type SyncNodeSignerSupport =
  | { supported: true; kind: SyncNodeSignerKind }
  | { supported: false; reason: SyncNodeSignerUnsupportedReason }

export class SyncNodeAuthorizationMismatchError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SyncNodeAuthorizationMismatchError'
  }
}

class SyncNodeSignerUnavailableError extends Error {
  constructor(message = 'This wallet cannot sign a raw EIP-7702 authorization for the SyncNode delegate') {
    super(message)
    this.name = 'SyncNodeSignerUnavailableError'
  }
}

/** A local key signs any authorization it is given; this is support by construction, not by name. */
function isLocalAuthorizationSigner(account: Account | undefined): boolean {
  if (!account || account.type !== 'local') {
    return false
  }
  return (
    isLocalSignAuthorizationAccount(account) ||
    ('experimental_signAuthorization' in account && typeof account.experimental_signAuthorization === 'function')
  )
}

/**
 * Whether the connected signer can sign the SyncNode delegate's raw EIP-7702 authorization.
 *
 * Supported only for a local signing key, or for a connector an operator verified on Sepolia to
 * sign arbitrary delegates (`REACT_APP_SYNCNODE_VERIFIED_RAW_AUTH_CONNECTORS`). Wallet names,
 * `wallet_getCapabilities` for the wallet's own delegate and viem's `signAuthorization` helper are
 * not evidence. Never probes the wallet with a signing request.
 */
export function resolveSyncNodeRawAuthorizationSigner(input: {
  chainId?: number
  walletClient?: WalletClient
  connectorId?: string
  verifiedConnectorIds: readonly string[]
}): SyncNodeSignerSupport {
  if (input.chainId !== SYNCNODE_DELEGATE_CHAIN_ID) {
    return { supported: false, reason: 'wrongChain' }
  }
  if (!input.walletClient?.account) {
    return { supported: false, reason: 'noWallet' }
  }
  if (isLocalAuthorizationSigner(input.walletClient.account)) {
    return { supported: true, kind: 'localAccount' }
  }
  if (
    input.connectorId !== undefined &&
    input.verifiedConnectorIds.includes(input.connectorId) &&
    typeof input.walletClient.request === 'function'
  ) {
    return { supported: true, kind: 'verifiedWalletRpc' }
  }
  return { supported: false, reason: 'unverifiedSigner' }
}

async function requestSignature(walletClient: WalletClient, request: SyncNodeAuthorizationRequest): Promise<unknown> {
  const account = walletClient.account
  if (!account) {
    throw new SyncNodeSignerUnavailableError()
  }
  if (account.type === 'local' && isLocalSignAuthorizationAccount(account)) {
    return account.signAuthorization({
      chainId: request.chainId,
      address: request.address,
      contractAddress: request.address,
      nonce: request.nonce,
    })
  }
  if (
    account.type === 'local' &&
    'experimental_signAuthorization' in account &&
    typeof account.experimental_signAuthorization === 'function'
  ) {
    return account.experimental_signAuthorization({
      contractAddress: request.address,
      chainId: request.chainId,
      nonce: request.nonce,
    })
  }
  try {
    return await performWalletJsonRpc(walletClient, 'wallet_signAuthorization', [
      { chainId: request.chainId, address: request.address, contractAddress: request.address, nonce: request.nonce },
    ])
  } catch (error) {
    if (isWalletSignAuthorizationUnavailableError(error)) {
      throw new SyncNodeSignerUnavailableError()
    }
    throw error
  }
}

/**
 * Signs exactly `request` (chain, delegate, nonce from `delegate-plan`) — no Permit2 signature and
 * no UserOperation. The returned authorization is checked before it leaves the browser: a wallet
 * that substituted its own delegate, another nonce or another account is refused.
 */
export async function signSyncNodeDelegateAuthorization(input: {
  walletClient: WalletClient
  owner: Address
  request: SyncNodeAuthorizationRequest
}): Promise<SyncNodeSignedAuthorization> {
  const { walletClient, request } = input
  const owner = getAddress(input.owner)
  if (!walletClient.account || !isAddressEqual(walletClient.account.address, owner)) {
    throw new SyncNodeAuthorizationMismatchError('The connected account is not the owner in the plan')
  }

  const signed = normalizeSignedAuthorization(await requestSignature(walletClient, request))
  if (signed.chainId !== request.chainId) {
    throw new SyncNodeAuthorizationMismatchError(`The wallet signed for chain ${signed.chainId}, not ${request.chainId}`)
  }
  if (!isAddressEqual(signed.address, request.address)) {
    throw new SyncNodeAuthorizationMismatchError(`The wallet designated ${signed.address}, not the SyncNode delegate`)
  }
  if (signed.nonce !== request.nonce) {
    throw new SyncNodeAuthorizationMismatchError(`The wallet signed nonce ${signed.nonce}, not ${request.nonce}`)
  }
  const signer = await recoverAuthorizationAddress({
    authorization: {
      contractAddress: signed.address,
      chainId: signed.chainId,
      nonce: signed.nonce,
      r: signed.r,
      s: signed.s,
      yParity: signed.yParity,
    },
  })
  if (!isAddressEqual(signer, owner)) {
    throw new SyncNodeAuthorizationMismatchError('The authorization is not signed by the owner')
  }
  return {
    chainId: signed.chainId,
    address: getAddress(signed.address),
    nonce: signed.nonce,
    r: signed.r,
    s: signed.s,
    yParity: signed.yParity,
  }
}
