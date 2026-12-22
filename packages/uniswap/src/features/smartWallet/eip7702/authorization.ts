import { UNISWAP_DELEGATION_ADDRESS } from 'uniswap/src/constants/addresses'
import type { SignedAuthorization } from 'uniswap/src/features/smartWallet/eip7702/signedAuthorizationTypes'
import { isEip7702SupportedChainId } from 'uniswap/src/features/smartWallet/eip7702/supportedChainIds'
import { toViemSignedAuthorizationList } from 'uniswap/src/features/smartWallet/eip7702/toViemSignedAuthorization'
import {
  isWalletSignAuthorizationUnavailableError,
  performWalletJsonRpc,
  WALLET_SIGN_AUTHORIZATION_UNAVAILABLE_MESSAGE,
  walletClientSupportsJsonRpcRequest,
} from 'uniswap/src/features/smartWallet/eip7702/walletSignAuthorizationRpc'
import type { Account, Address, Hash, WalletClient } from 'viem'
import { getAddress, zeroAddress } from 'viem'

export { WALLET_SIGN_AUTHORIZATION_UNAVAILABLE_MESSAGE }

export type SignDelegateAuthorizationInput = {
  walletClient: WalletClient
  chainId: number
  /** EIP-7702 delegation implementation address (designator target); defaults to {@link UNISWAP_DELEGATION_ADDRESS}. */
  contractAddress?: Address
  /** When set, skips `eth_getTransactionCount` for JSON-RPC wallets. */
  nonce?: number
}

export type SendDelegationTransactionInput = {
  walletClient: WalletClient
  chainId: number
  authorizationList: SignedAuthorization[]
  /** Optional calldata executed by the delegated EOA (defaults to empty). */
  data?: `0x${string}`
  value?: bigint
}

/** Local / keyring accounts: viem `account.signAuthorization` (see `createTestLocalWalletClient`). */
export type LocalSignAuthorizationAccount = Account & {
  signAuthorization: (args: {
    chainId: number
    address: Address
    contractAddress?: Address
    nonce?: number
  }) => Promise<SignedAuthorization>
}

export function isLocalSignAuthorizationAccount(
  account: Account | undefined,
): account is LocalSignAuthorizationAccount {
  return Boolean(
    account && typeof (account as LocalSignAuthorizationAccount).signAuthorization === 'function',
  )
}

function rethrowWalletSignAuthorizationError(error: unknown): never {
  if (isWalletSignAuthorizationUnavailableError(error)) {
    throw new Error(WALLET_SIGN_AUTHORIZATION_UNAVAILABLE_MESSAGE)
  }
  throw error
}

/**
 * Normalizes `wallet_signAuthorization` / viem return shapes for downstream type-0x4 txs.
 */
export function normalizeSignedAuthorization(value: unknown): SignedAuthorization {
  if (typeof value !== 'object' || value === null) {
    throw new Error('Invalid signed authorization payload')
  }
  const signed = value as Record<string, unknown>
  const chainId = Number(signed.chainId)
  const nonce = Number(signed.nonce)
  if (!Number.isFinite(chainId) || !Number.isFinite(nonce)) {
    throw new Error('Invalid signed authorization: chainId and nonce are required')
  }

  const address = getAddress(String(signed.address ?? signed.contractAddress))
  const r = String(signed.r)
  const s = String(signed.s)
  if (!r.startsWith('0x') || !s.startsWith('0x')) {
    throw new Error('Invalid signed authorization: r/s must be hex')
  }

  const yParity =
    typeof signed.yParity === 'number'
      ? signed.yParity
      : typeof signed.v === 'bigint'
      ? Number(signed.v % 2n)
      : typeof signed.v === 'number'
      ? signed.v % 2
      : 0

  return {
    address,
    chainId,
    nonce,
    r: r as `0x${string}`,
    s: s as `0x${string}`,
    yParity,
  }
}

/**
 * Signs an EIP-7702 authorization delegating the EOA to `contractAddress` for `chainId`.
 *
 * - Local/custom accounts: viem `signAuthorization` (account.signAuthorization).
 * - JSON-RPC (extension / injected): `wallet_signAuthorization` per EIP-7702 wallet RPC.
 */
export async function signDelegateAuthorization(
  input: SignDelegateAuthorizationInput,
): Promise<SignedAuthorization> {
  const { walletClient, chainId } = input
  if (!isEip7702SupportedChainId(chainId)) {
    throw new Error(`EIP-7702 is not supported on chainId ${chainId}`)
  }
  const account = walletClient.account
  if (!account) {
    throw new Error('Wallet client account is required to sign EIP-7702 authorization')
  }
  const contractAddress = input.contractAddress ?? UNISWAP_DELEGATION_ADDRESS

  if (isLocalSignAuthorizationAccount(account)) {
    const signed = await account.signAuthorization({
      chainId,
      address: contractAddress,
      contractAddress,
      ...(input.nonce !== undefined ? { nonce: input.nonce } : {}),
    })
    return normalizeSignedAuthorization(signed)
  }

  if (!walletClientSupportsJsonRpcRequest(walletClient)) {
    throw new Error('Wallet client does not support wallet_signAuthorization JSON-RPC')
  }

  const nonce =
    input.nonce ??
    Number(
      await performWalletJsonRpc(walletClient, 'eth_getTransactionCount', [
        account.address,
        'pending',
      ]),
    )

  let signed: unknown
  try {
    signed = await performWalletJsonRpc(walletClient, 'wallet_signAuthorization', [
      {
        chainId,
        address: contractAddress,
        contractAddress,
        nonce,
      },
    ])
  } catch (error) {
    rethrowWalletSignAuthorizationError(error)
  }

  return normalizeSignedAuthorization(signed)
}

/**
 * Signs an authorization that clears delegation (delegate to zero address).
 */
export async function signRevokeDelegationAuthorization(
  input: SignDelegateAuthorizationInput,
): Promise<SignedAuthorization> {
  return signDelegateAuthorization({ ...input, contractAddress: zeroAddress })
}

/**
 * Submits a type-0x4 (EIP-7702) transaction that applies `authorizationList` on-chain.
 */
export async function sendEip7702Transaction(input: SendDelegationTransactionInput): Promise<Hash> {
  const { walletClient, chainId, authorizationList } = input
  if (!isEip7702SupportedChainId(chainId)) {
    throw new Error(`EIP-7702 is not supported on chainId ${chainId}`)
  }
  const account = walletClient.account
  if (!account) {
    throw new Error('Wallet client account is required to send EIP-7702 transaction')
  }
  return walletClient.sendTransaction({
    account,
    chain: walletClient.chain,
    type: 'eip7702',
    to: account.address,
    data: input.data ?? '0x',
    value: input.value ?? 0n,
    authorizationList: toViemSignedAuthorizationList(authorizationList),
  })
}

/** Enable smart wallet: sign + broadcast delegation authorization (no-op calldata). */
export async function enableEip7702Delegation(
  input: SignDelegateAuthorizationInput,
): Promise<Hash> {
  const authorization = await signDelegateAuthorization(input)
  return sendEip7702Transaction({
    walletClient: input.walletClient,
    chainId: input.chainId,
    authorizationList: [authorization],
  })
}

/** Revoke smart wallet delegation for the chain. */
export async function revokeEip7702Delegation(
  input: SignDelegateAuthorizationInput,
): Promise<Hash> {
  const authorization = await signRevokeDelegationAuthorization(input)
  return sendEip7702Transaction({
    walletClient: input.walletClient,
    chainId: input.chainId,
    authorizationList: [authorization],
  })
}

export function isSignedAuthorization(
  value: { r?: string; s?: string; yParity?: number } | SignedAuthorization,
): value is SignedAuthorization {
  return typeof value.r === 'string' && typeof value.s === 'string' && value.yParity !== undefined
}
