/**
 * Minimal test stub for `uniswap/.../__generated__/types-and-hooks`.
 * Exports `Chain` (must match codegen string values for chainInfo / toGraphQLChain)
 * and tick query hooks as jest.fn — avoids loading the full GraphQL bundle in narrow tests.
 */
export enum Chain {
  Arbitrum = 'ARBITRUM',
  ArbitrumSepolia = 'ARBITRUM_SEPOLIA',
  AstrochainSepolia = 'ASTROCHAIN_SEPOLIA',
  Avalanche = 'AVALANCHE',
  Base = 'BASE',
  BaseSepolia = 'BASE_SEPOLIA',
  Blast = 'BLAST',
  Bnb = 'BNB',
  Celo = 'CELO',
  Ethereum = 'ETHEREUM',
  EthereumGoerli = 'ETHEREUM_GOERLI',
  EthereumSepolia = 'ETHEREUM_SEPOLIA',
  MonadTestnet = 'MONAD_TESTNET',
  Optimism = 'OPTIMISM',
  Polygon = 'POLYGON',
  Solana = 'SOLANA',
  Soneium = 'SONEIUM',
  Unichain = 'UNICHAIN',
  UnknownChain = 'UNKNOWN_CHAIN',
  Worldchain = 'WORLDCHAIN',
  XLayer = 'X_LAYER',
  Zksync = 'ZKSYNC',
  Zora = 'ZORA',
}

export const useAllV3TicksQuery = jest.fn()
export const useAllV4TicksQuery = jest.fn()
