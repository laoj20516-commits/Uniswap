import { createPublicClient, http } from 'viem'
import { 
  mainnet,
  polygon,
  optimism,
  arbitrum,
  base,
  sepolia,
  bsc,
  avalanche
} from 'viem/chains'

// 创建主网客户端
export const mainnetClient = createPublicClient({
  chain: mainnet,
  transport: http('https://eth-mainnet.g.alchemy.com/v2/SVLDToYkI6Miweyrv2DGTMpskqU_g9ZB'),
})

// 创建 BSC 客户端
export const bscClient = createPublicClient({
  chain: bsc,
  transport: http('https://bsc-dataseed1.binance.org'),
})

// 创建 Polygon 客户端
export const polygonClient = createPublicClient({
  chain: polygon,
  transport: http('https://polygon-mainnet.g.alchemy.com/v2/SVLDToYkI6Miweyrv2DGTMpskqU_g9ZB'),
})

// 创建 Avalanche 客户端
export const avalancheClient = createPublicClient({
  chain: avalanche,
  transport: http('https://api.avax.network/ext/bc/C/rpc'),
})

// 创建 Optimism 客户端
export const optimismClient = createPublicClient({
  chain: optimism,
  transport: http('https://mainnet.optimism.io'),
})

// 创建 Arbitrum 客户端
export const arbitrumClient = createPublicClient({
  chain: arbitrum,
  transport: http('https://arb1.arbitrum.io/rpc'),
})

// 创建 Base 客户端
export const baseClient = createPublicClient({
  chain: base,
  transport: http('https://mainnet.base.org'),
})

// 创建 Sepolia 客户端
export const sepoliaClient = createPublicClient({
  chain: sepolia,
  transport: http('https://rpc.sepolia.org'),
})

// 根据链 ID 获取对应的客户端
export function getClientByChainId(chainId: number) {
  switch (chainId) {
    case mainnet.id:
      return mainnetClient
    case bsc.id:
      return bscClient
    case polygon.id:
      return polygonClient
    case avalanche.id:
      return avalancheClient
    case optimism.id:
      return optimismClient
    case arbitrum.id:
      return arbitrumClient
    case base.id:
      return baseClient
    case sepolia.id:
      return sepoliaClient
    default:
      return mainnetClient
  }
} 