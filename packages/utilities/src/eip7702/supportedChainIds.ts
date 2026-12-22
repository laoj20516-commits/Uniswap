/**
 * EIP-7702 encode/swap/delegation chain allowlist (numeric chain IDs).
 * Frontend maps these to `UniverseChainId` in `packages/uniswap/src/features/smartWallet/eip7702/supportedChainIds.ts`.
 */
export const EIP7702_SUPPORTED_CHAIN_IDS: readonly number[] = [
  1, // Ethereum mainnet
  11155111, // Sepolia
  10, // Optimism
  42161, // Arbitrum One
  8453, // Base
  137, // Polygon
  56, // BNB
  81457, // Blast
  43114, // Avalanche
  42220, // Celo
  480, // World Chain
  130, // Unichain
  7777777, // Zora
  324, // zkSync
  59144, // Linea
  1868, // Soneium
] as const

const EIP7702_SUPPORTED_SET = new Set<number>(EIP7702_SUPPORTED_CHAIN_IDS)

export function isEip7702SupportedChainId(chainId: number | undefined): boolean {
  return chainId != null && EIP7702_SUPPORTED_SET.has(chainId)
}
