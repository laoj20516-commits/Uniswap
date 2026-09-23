import type { Address } from 'viem'

/**
 * EIP-7702 signed authorization after `normalizeSignedAuthorization` / wallet RPC.
 * Uses `address` (delegate impl) per `wallet_signAuthorization` responses; map to viem via
 * {@link toViemSignedAuthorization} before `sendTransaction({ type: 'eip7702' })`.
 */
export type SignedAuthorization = {
  address: Address
  chainId: number
  nonce: number
  r: `0x${string}`
  s: `0x${string}`
  yParity: number
  v?: number | bigint
}

export type SignAuthorizationParameters = {
  account: {
    signAuthorization: (
      args: Omit<SignedAuthorization, 'r' | 's' | 'yParity'> & { contractAddress?: Address },
    ) => Promise<SignedAuthorization>
  }
  chainId: number
  contractAddress: Address
  nonce?: number
}
