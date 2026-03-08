/**
 * CoinGecko chain mappings – single source of truth
 *
 * Maps backend Chain (GraphQL enum) to CoinGecko API identifiers:
 * - Platform ID: used for contract endpoints, e.g. /coins/{platform}/contract/{address}
 * - Native token ID: used for native tokens (ETH, MATIC, SOL, etc.), e.g. /coins/{id}/market_chart
 *
 * Used by: tokenMarketService, scripts (generateHistoricalPriceData, addTokenToLocalTokens, etc.)
 * Import from here instead of defining local maps.
 */

import { MAINNET_CHAIN } from './chainAddresses.js'
import type { Chain } from '../types/chain.js'
import { Chain as ChainEnum } from '../types/chain.js'

/** Chain → CoinGecko platform ID (for contract address lookups). Partial: unsupported chains have no entry. */
export const CHAIN_TO_COINGECKO_PLATFORM: Partial<Record<Chain, string>> = {
  [MAINNET_CHAIN]: 'ethereum',
  [ChainEnum.EthereumGoerli]: 'ethereum',
  [ChainEnum.EthereumSepolia]: 'ethereum',
  [ChainEnum.Polygon]: 'polygon-pos',
  [ChainEnum.Arbitrum]: 'arbitrum-one',
  [ChainEnum.Optimism]: 'optimistic-ethereum',
  [ChainEnum.Base]: 'base',
  [ChainEnum.Avalanche]: 'avalanche',
  [ChainEnum.Celo]: 'celo',
  [ChainEnum.Bnb]: 'binance-smart-chain',
  [ChainEnum.Blast]: 'base',
  [ChainEnum.Zora]: 'base',
  [ChainEnum.Zksync]: 'zksync',
  [ChainEnum.Unichain]: 'ethereum',
  [ChainEnum.Soneium]: 'ethereum',
  [ChainEnum.AstrochainSepolia]: 'ethereum',
  [ChainEnum.Worldchain]: 'ethereum',
  [ChainEnum.MonadTestnet]: 'ethereum',
  [ChainEnum.ArbitrumSepolia]: 'arbitrum-one',
  [ChainEnum.BaseSepolia]: 'base',
  [ChainEnum.Solana]: 'solana',
  [ChainEnum.UnknownChain]: 'ethereum', // fallback: Goerli 已弃用
}

/** Chain → CoinGecko native token coin ID (for native token price/history). Partial: unsupported chains have no entry. */
export const CHAIN_TO_COINGECKO_NATIVE_TOKEN_ID: Partial<Record<Chain, string>> = {
  [MAINNET_CHAIN]: 'ethereum',
  [ChainEnum.EthereumGoerli]: 'ethereum',
  [ChainEnum.EthereumSepolia]: 'ethereum',
  [ChainEnum.Polygon]: 'matic-network',
  [ChainEnum.Arbitrum]: 'ethereum',
  [ChainEnum.Optimism]: 'ethereum',
  [ChainEnum.Base]: 'ethereum',
  [ChainEnum.Avalanche]: 'avalanche-2',
  [ChainEnum.Celo]: 'celo',
  [ChainEnum.Bnb]: 'binancecoin',
  [ChainEnum.Blast]: 'ethereum',
  [ChainEnum.Zora]: 'ethereum',
  [ChainEnum.Zksync]: 'ethereum',
  [ChainEnum.Unichain]: 'ethereum',
  [ChainEnum.Soneium]: 'ethereum',
  [ChainEnum.AstrochainSepolia]: 'ethereum',
  [ChainEnum.Worldchain]: 'ethereum',
  [ChainEnum.MonadTestnet]: 'ethereum',
  [ChainEnum.ArbitrumSepolia]: 'ethereum',
  [ChainEnum.BaseSepolia]: 'ethereum',
  [ChainEnum.Solana]: 'solana',
  [ChainEnum.UnknownChain]: 'ethereum', // fallback: Goerli 已弃用
}

/**
 * Get CoinGecko platform ID for a chain (for contract endpoints).
 * @returns platform id or null if chain is not supported by CoinGecko
 */
export function getCoinGeckoPlatform(chain: Chain): string | null {
  return CHAIN_TO_COINGECKO_PLATFORM[chain] ?? null
}

/**
 * Get CoinGecko native token ID for a chain (for native token price/history).
 * @returns coin id or null if chain is not supported
 */
export function getCoinGeckoNativeTokenId(chain: Chain): string | null {
  return CHAIN_TO_COINGECKO_NATIVE_TOKEN_ID[chain] ?? null
}
