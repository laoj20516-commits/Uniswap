/**
 * Bridge address lookup — single source of truth for bridged base and bridge token addresses.
 *
 * Chain IDs 使用 @laotl5342/sdk-core ChainId，与 server/frontend 一致。
 * When frontend or token-list-bridge-utils chainify list changes, keep this in sync.
 */

import { ChainId } from '@laotl5342/sdk-core'

/** Bridged base addresses (mainnet token addresses that are bridge bases per L2) */
export const BRIDGED_BASE = {
  PolMainnet: '0x455e53cbb86018ac2b8092fdcd39d8444affc3f6',
  MaticMainnet: '0x7d1afa7b718fb893db30a3abc0cfc608aacfebb0',
  MaticBnb: '0xcc42724c6683b7e57334c4e856f4c9965ed682bd',
  MaticArbitrum: '0x561877b6b3dd7651313794e5f2894b2f18be0766',
  BnbMainnet: '0xb8c77482e45f1f44de1745f52c74426c631bdd52',
  BnbArbitrum: '0x20865e63b111b2649ef829ec220536c82c58ad7b',
  CeloMainnet: '0x471ece3750da237f93b8e339c536989b8978a438',
  AvaxBnb: '0x1ce0c2827e2ef14d5c4f29a091d735a204794041',
  MaticUnichain: '0xf6ac97b05b3bc92f829c7584b25839906507176b',
  WethMainnet: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
} as const

function getBridgedBaseAddressesForChain(chainId: number): readonly string[] {
  switch (chainId) {
    case ChainId.MAINNET:
      return [
        BRIDGED_BASE.PolMainnet,
        BRIDGED_BASE.MaticMainnet,
        BRIDGED_BASE.BnbMainnet,
        BRIDGED_BASE.CeloMainnet,
        BRIDGED_BASE.WethMainnet,
      ]
    case ChainId.BNB:
      return [BRIDGED_BASE.MaticBnb, BRIDGED_BASE.AvaxBnb]
    case ChainId.UNICHAIN:
      return [BRIDGED_BASE.MaticUnichain]
    case ChainId.ARBITRUM_ONE:
      return [BRIDGED_BASE.MaticArbitrum, BRIDGED_BASE.BnbArbitrum]
    case ChainId.BASE:
    case ChainId.OPTIMISM:
    case ChainId.WORLDCHAIN:
    case ChainId.ZKSYNC:
    case ChainId.SONEIUM:
    case ChainId.ZORA:
    case ChainId.BLAST:
      return [BRIDGED_BASE.WethMainnet]
    default:
      return []
  }
}

/** L2 链 ID 列表，用于构建 BRIDGED_BASE_ADDRESSES_BY_CHAIN_ID；供 chainAddresses / chainInfoService 使用 */
export const BRIDGE_L2_CHAIN_IDS = [
  ChainId.UNICHAIN,
  ChainId.BASE,
  ChainId.ARBITRUM_ONE,
  ChainId.OPTIMISM,
  ChainId.BNB,
  ChainId.WORLDCHAIN,
  ChainId.ZKSYNC,
  ChainId.SONEIUM,
  ChainId.ZORA,
  ChainId.BLAST,
] as const
const EXTENDED_CHAIN_IDS = [
  ChainId.ZKSYNC,
  ChainId.WORLDCHAIN,
  ChainId.SOLANA,
  ChainId.BLAST,
  ChainId.ZORA,
  ChainId.MONAD,
  ChainId.SEPOLIA,
  ChainId.UNICHAIN_SEPOLIA,
] as const

export const BRIDGED_BASE_ADDRESSES_BY_CHAIN_ID: Readonly<Record<number, readonly string[]>> = {
  [ChainId.MAINNET]: getBridgedBaseAddressesForChain(ChainId.MAINNET),
  ...Object.fromEntries(BRIDGE_L2_CHAIN_IDS.map((c) => [c, getBridgedBaseAddressesForChain(c)])),
  ...Object.fromEntries(EXTENDED_CHAIN_IDS.map((c) => [c, [] as readonly string[]])),
}

export function getBridgedBaseAddressesFlat(): readonly string[] {
  return [...new Set(Object.values(BRIDGED_BASE_ADDRESSES_BY_CHAIN_ID).flat())]
}

const BRIDGE_TOKEN_LOOKUP: Record<string, string> = {
  [`${ChainId.ARBITRUM_ONE}_USDC`]: '0xaf88d065e77c8cc2239327c5edb3a432268e5831',
  [`${ChainId.ARBITRUM_ONE}_USDT`]: '0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9',
  [`${ChainId.ARBITRUM_ONE}_WBTC`]: '0x2f2a2543b76a4166549f7aab2e75bef0aefc5b0f',
  [`${ChainId.ARBITRUM_ONE}_WETH`]: '0x82af49447d8a07e3bd95bd0d56f35241523fbab1',
  [`${ChainId.ARBITRUM_ONE}_DAI`]: '0xda10009cbd5d07dd0cecc66161fc93d7c9000da1',
  [`${ChainId.BASE}_USDC`]: '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913',
  [`${ChainId.BASE}_WBTC`]: '0x77852614a2ff43da832c536f847df0dafd627708',
  [`${ChainId.BASE}_WETH`]: '0x4200000000000000000000000000000000000006',
  [`${ChainId.OPTIMISM}_USDC`]: '0x0b2c639c533813f4aa9d7837caf62653d097ff85',
  [`${ChainId.OPTIMISM}_USDT`]: '0x94b008aa00579c1307b0ef2c499ad98a8ce58e58',
  [`${ChainId.OPTIMISM}_WBTC`]: '0x68f180fcce6836688e9084f035309e29bf0a2095',
  [`${ChainId.OPTIMISM}_WETH`]: '0x4200000000000000000000000000000000000006',
  [`${ChainId.OPTIMISM}_DAI`]: '0xda10009cbd5d07dd0cecc66161fc93d7c9000da1',
  [`${ChainId.OPTIMISM}_UNI`]: '0x1f9840a85d5af5bf1d1762f925bdaddc4201f984',
  [`${ChainId.BNB}_USDC`]: '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d',
  [`${ChainId.BNB}_USDT`]: '0x55d398326f99059ff775485246999027b3197955',
  [`${ChainId.ZKSYNC}_USDC`]: '0x1d17cbcf0d6d143135ae902365d2e5e2a16538d4',
  [`${ChainId.ZKSYNC}_WETH`]: '0x5aea5775959fbc2557cc8789bc1bf90a239d9a91',
  [`${ChainId.ZORA}_USDC`]: '0xcccccccc7021b32ebb4e8c08314bd62f7c653ec4',
  [`${ChainId.ZORA}_WETH`]: '0x4200000000000000000000000000000000000006',
  [`${ChainId.WORLDCHAIN}_USDC`]: '0x79a02482a880bce3f13e09da970dc34db4cd24d1',
  [`${ChainId.WORLDCHAIN}_WETH`]: '0x4200000000000000000000000000000000000006',
  [`${ChainId.SONEIUM}_USDC`]: '0xba9986d2381edf1da03b0b9c1f8b00dc4aacc369',
  [`${ChainId.SONEIUM}_WETH`]: '0x4200000000000000000000000000000000000006',
  [`${ChainId.UNICHAIN}_USDC`]: '0x078d782b760474a361dda0af3839290b0ef57ad6',
  [`${ChainId.BLAST}_WETH`]: '0x4300000000000000000000000000000000000004',
  [`${ChainId.MONAD}_USDC`]: '0x754704Bc059F8C67012fEd69BC8A327a5aafb603',
  [`${ChainId.MONAD}_WMON`]: '0x3bd359C1119dA7Da1D913D1C4D2B7c461115433A',
  [`${ChainId.MONAD}_AUSD`]: '0x00000000eFE302BEAA2b3e6e1b18d08D69a9012a',
  [`${ChainId.MAINNET}_SOL`]: '0xD31a59c85aE9D8edEFEc411D448f90841571b89c',
  [`${ChainId.MAINNET}_USDC`]: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
  [`${ChainId.MAINNET}_USDT`]: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
  [`${ChainId.MAINNET}_WBTC`]: '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599',
  [`${ChainId.MAINNET}_WETH`]: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
  [`${ChainId.MAINNET}_DAI`]: '0x6b175474e89094c44da98b954eedeac495271d0f',
  [`${ChainId.MAINNET}_UNI`]: '0x1f9840a85d5af5bf1d1762f925bdaddc4201f984',
  [`${ChainId.SEPOLIA}_UNI`]: '0x1f9840a85d5af5bf1d1762f925bdaddc4201f984',
}

export function getBridgeTokenAddressByChainId(
  chainId: number,
  tokenType: string,
): string | undefined {
  const key = `${chainId}_${tokenType.toUpperCase()}`
  return BRIDGE_TOKEN_LOOKUP[key]
}

export function getBridgeTokenAddressesFlat(): readonly string[] {
  return Object.values(BRIDGE_TOKEN_LOOKUP)
}
