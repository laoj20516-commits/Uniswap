/**
 * 链相关类型（与前端一致，不受 sync:graphql-types 覆盖）
 *
 * 前端约定（packages/uniswap/src/features/chains/types.ts）：
 * - Chain 来自 types-and-hooks.ts，前端用别名 BackendChainId = Chain
 * - GqlChainId = Exclude<BackendChainId, BackendChainId.UnknownChain | BackendChainId.EthereumGoerli>
 *
 * Server 本地定义 Chain，避免运行时加载 graphql.ts（含对 types-and-hooks 的大量 type import，
 * 在部分 ESM 环境下可能触发解析/加载问题）。需与 graphql.ts、types-and-hooks 的 Chain 保持一致。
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
  Zora = 'ZORA'
}

/** 与前端 types.ts 的 GqlChainId 一致：排除 UnknownChain、EthereumGoerli，用于 gqlChains / GraphQL chains 参数 */
export type GqlChainId = Exclude<Chain, Chain.UnknownChain | Chain.EthereumGoerli>;
