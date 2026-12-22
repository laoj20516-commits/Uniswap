import type { WalletClient } from 'viem'

/** Minimal wallet surface for active-chain checks (MetaMask eth_chainId vs wagmi chain). */
export type WalletActiveChainClient = Partial<Pick<WalletClient, 'getChainId' | 'chain'>>

/**
 * Wallet eth_chainId for Permit2 / EIP-712 guards. Prefer `getChainId()` (MetaMask
 * active chain) over wagmi `chainId` when the user has not switched networks in-wallet.
 */
export async function resolveWalletActiveChainId(
  walletClient: WalletActiveChainClient,
): Promise<number | undefined> {
  if (typeof walletClient.getChainId === 'function') {
    return walletClient.getChainId()
  }
  return walletClient.chain?.id
}

/** Narrow wagmi `useWalletClient().data` (often `{}` without chain generics) to viem WalletClient. */
export function asWalletClient(data: unknown): WalletClient | null {
  if (!data || typeof data !== 'object') {
    return null
  }
  return data as WalletClient
}
