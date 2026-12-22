import { createWalletClient, custom, WalletClient, Chain } from 'viem'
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

// 定义支持的链
const supportedChains: Record<number, Chain> = {
  [mainnet.id]: mainnet,
  [bsc.id]: bsc,
  [polygon.id]: polygon,
  [avalanche.id]: avalanche,
  [optimism.id]: optimism,
  [arbitrum.id]: arbitrum,
  [base.id]: base,
  [sepolia.id]: sepolia,
}

// 创建钱包客户端的工厂函数
export const createWalletClientForChain = (chainId: number): WalletClient | null => {
  // 检查是否在浏览器环境中
  if (typeof window === 'undefined' || !window.ethereum) {
    return null
  }

  const chain = supportedChains[chainId]
  if (!chain) {
    return null
  }

  return createWalletClient({
    chain,
    transport: custom(window.ethereum),
  })
}

// 获取默认钱包客户端（主网）
export const getDefaultWalletClient = (): WalletClient | null => {
  return createWalletClientForChain(mainnet.id)
}

// 根据链ID获取钱包客户端
export const getWalletClientByChainId = (chainId: number): WalletClient | null => {
  return createWalletClientForChain(chainId)
} 