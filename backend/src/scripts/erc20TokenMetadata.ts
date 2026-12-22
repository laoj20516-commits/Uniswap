/**
 * Token metadata (name, decimals, display symbol) for ERC20_ADDRESSES tokens.
 * Used by generateStablecoinsDataSource to create full token entries.
 */
import { TokenKey } from '../constants/tokenKeys.js'

export interface TokenMetadata {
  name: string
  decimals: number
  symbol: string // display symbol (e.g. USDC, not USDC_ARBITRUM)
}

export const ERC20_TOKEN_METADATA: Record<string, TokenMetadata> = {
  // Mainnet
  [TokenKey.USDC]: { name: 'USD//C', decimals: 6, symbol: 'USDC' },
  [TokenKey.USDT]: { name: 'Tether USD', decimals: 6, symbol: 'USDT' },
  [TokenKey.DAI]: { name: 'Dai Stablecoin', decimals: 18, symbol: 'DAI' },
  [TokenKey.WBTC]: { name: 'Wrapped BTC', decimals: 8, symbol: 'WBTC' },
  [TokenKey.MATIC_MAINNET]: { name: 'Polygon', decimals: 18, symbol: 'MATIC' },
  [TokenKey.UNI]: { name: 'Uniswap', decimals: 18, symbol: 'UNI' },
  [TokenKey.LDO]: { name: 'Lido DAO', decimals: 18, symbol: 'LDO' },
  [TokenKey.NMR]: { name: 'Numeraire', decimals: 18, symbol: 'NMR' },
  [TokenKey.MNW]: { name: 'Morpho', decimals: 18, symbol: 'MNW' },
  [TokenKey.WETH]: { name: 'Wrapped Ether', decimals: 18, symbol: 'WETH' },

  // Arbitrum
  [TokenKey.USDC_ARBITRUM]: { name: 'USD//C', decimals: 6, symbol: 'USDC' },
  [TokenKey.USDT_ARBITRUM_ONE]: { name: 'Tether USD', decimals: 6, symbol: 'USDT' },
  [TokenKey.DAI_ARBITRUM_ONE]: { name: 'Dai stable coin', decimals: 18, symbol: 'DAI' },
  [TokenKey.WBTC_ARBITRUM_ONE]: { name: 'Wrapped BTC', decimals: 8, symbol: 'WBTC' },
  [TokenKey.ARB]: { name: 'Arbitrum', decimals: 18, symbol: 'ARB' },

  // Base
  [TokenKey.USDC_BASE]: { name: 'USD Coin', decimals: 6, symbol: 'USDC' },
  [TokenKey.WBTC_BASE]: { name: 'Wrapped BTC', decimals: 8, symbol: 'WBTC' },

  // Optimism
  [TokenKey.USDC_OPTIMISM]: { name: 'USD//C', decimals: 6, symbol: 'USDC' },
  [TokenKey.USDT_OPTIMISM]: { name: 'Tether USD', decimals: 6, symbol: 'USDT' },
  [TokenKey.DAI_OPTIMISM]: { name: 'Dai stable coin', decimals: 18, symbol: 'DAI' },
  [TokenKey.WBTC_OPTIMISM]: { name: 'Wrapped BTC', decimals: 8, symbol: 'WBTC' },
  [TokenKey.OP]: { name: 'Optimism', decimals: 18, symbol: 'OP' },

  // Polygon
  [TokenKey.USDC_POLYGON]: { name: 'USD Coin', decimals: 6, symbol: 'USDC' },
  [TokenKey.USDT_POLYGON]: { name: 'Tether USD', decimals: 6, symbol: 'USDT' },
  [TokenKey.DAI_POLYGON]: { name: 'Dai Stablecoin', decimals: 18, symbol: 'DAI' },
  [TokenKey.WBTC_POLYGON]: { name: 'Wrapped BTC', decimals: 8, symbol: 'WBTC' },
  [TokenKey.WETH_POLYGON]: { name: 'Wrapped Ether', decimals: 18, symbol: 'WETH' },
  [TokenKey.POL]: { name: 'Polygon', decimals: 18, symbol: 'POL' },
  [TokenKey.WPOL]: { name: 'Wrapped POL', decimals: 18, symbol: 'WPOL' },

  // BNB / BSC
  [TokenKey.USDC_BNB]: { name: 'USDC', decimals: 18, symbol: 'USDC' },
  [TokenKey.USDT_BNB]: { name: 'USDT', decimals: 18, symbol: 'USDT' },
  [TokenKey.BTC_BSC]: { name: 'Bitcoin BEP2', decimals: 18, symbol: 'BTCB' },
  [TokenKey.ETH_BSC]: { name: 'Ethereum', decimals: 18, symbol: 'ETH' },
  [TokenKey.BUSD_BSC]: { name: 'BUSD', decimals: 18, symbol: 'BUSD' },
  [TokenKey.DAI_BSC]: { name: 'DAI', decimals: 18, symbol: 'DAI' },
  [TokenKey.BNB]: { name: 'BNB', decimals: 18, symbol: 'BNB' },
  [TokenKey.WBNB]: { name: 'Wrapped BNB', decimals: 18, symbol: 'WBNB' },

  // Avalanche
  [TokenKey.USDC_AVALANCHE]: { name: 'USDC Token', decimals: 6, symbol: 'USDC' },
  [TokenKey.USDT_AVALANCHE]: { name: 'Tether USD', decimals: 6, symbol: 'USDT' },
  [TokenKey.WETH_AVALANCHE]: { name: 'Wrapped Ether', decimals: 18, symbol: 'WETH' },
  [TokenKey.DAI_AVALANCHE]: { name: 'Dai.e Token', decimals: 18, symbol: 'DAI.e' },
  [TokenKey.WAVAX]: { name: 'Wrapped AVAX', decimals: 18, symbol: 'WAVAX' },

  // Celo
  [TokenKey.USDC_CELO]: { name: 'USD Coin', decimals: 6, symbol: 'USDC' },
  [TokenKey.CUSD_CELO]: { name: 'Celo Dollar', decimals: 18, symbol: 'CUSD' },
  [TokenKey.CELO_CELO]: { name: 'Celo', decimals: 18, symbol: 'CELO' },
  [TokenKey.PORTAL_ETH_CELO]: { name: 'Portal Ether', decimals: 18, symbol: 'ETH' },

  // ZkSync, Zora, World Chain, Soneium, Unichain
  [TokenKey.USDC_ZKSYNC]: { name: 'USDC', decimals: 6, symbol: 'USDC' },
  [TokenKey.USDC_ZORA]: { name: 'USD Coin', decimals: 6, symbol: 'USDC' },
  [TokenKey.USDC_WORLD_CHAIN]: { name: 'Bridged USDC', decimals: 6, symbol: 'USDC.e' },
  [TokenKey.USDC_SONEIUM]: { name: 'Soneium Bridged USDC', decimals: 6, symbol: 'USDCE' },
  [TokenKey.USDC_UNICHAIN]: { name: 'USD//C', decimals: 6, symbol: 'USDC' },

  // Solana
  [TokenKey.USDC_SOLANA]: { name: 'USD Coin', decimals: 6, symbol: 'USDC' },
  [TokenKey.WSOL]: { name: 'Wrapped SOL', decimals: 9, symbol: 'WSOL' },

  // Blast
  [TokenKey.USDB_BLAST]: { name: 'USDB', decimals: 18, symbol: 'USDB' },

  // Testnets
  [TokenKey.USDC_SEPOLIA]: { name: 'USD//C', decimals: 6, symbol: 'USDC' },
  [TokenKey.USDC_MONAD]: { name: 'USD Coin', decimals: 6, symbol: 'USDC' },
  [TokenKey.AUSD_MONAD]: { name: 'Agora USD', decimals: 6, symbol: 'AUSD' },
  [TokenKey.USDC_UNICHAIN_SEPOLIA]: { name: 'USD//C', decimals: 6, symbol: 'USDC' },
  [TokenKey.WMON]: { name: 'Wrapped Monad', decimals: 18, symbol: 'WMON' },
}

export function getTokenMetadata(tokenKey: string): TokenMetadata | undefined {
  return ERC20_TOKEN_METADATA[tokenKey]
}

/** Derive display symbol from token key when metadata is missing */
export function deriveSymbolFromKey(tokenKey: string): string {
  const meta = ERC20_TOKEN_METADATA[tokenKey]
  if (meta) {return meta.symbol}
  const parts = tokenKey.split('_')
  return parts[0] ?? tokenKey
}
