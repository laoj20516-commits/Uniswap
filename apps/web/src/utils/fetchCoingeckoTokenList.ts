/**
 * 前端统一通过本地后端代理获取 CoinGecko Token List，支持多链。
 * @param chain 链名，如 'avalanche'、'ethereum'、'polygon' 等
 * @returns {Promise<{ success: boolean, chain: string, tokens: any[] }>} 标准化结构
 */
export async function fetchCoingeckoTokenList(chain: string = 'avalanche') {
  const url = `/api/proxy/coingecko-tokenlist?chain=${encodeURIComponent(chain)}`
  const res = await fetch(url, { method: 'GET' })
  if (!res.ok) {
    throw new Error(`Failed to fetch token list for ${chain}`)
  }
  return res.json() as Promise<{ success: boolean; chain: string; tokens: any[] }>
}

/**
 * 支持的主流链列表，可用于下拉选择或自动切换
 */
export const COINGECKO_SUPPORTED_CHAINS = [
  'avalanche',
  'ethereum',
  'polygon',
  'arbitrum',
  'optimism',
  'base',
  'bsc',
  'fantom',
  'celo',
  'gnosis',
  'harmony',
  'moonriver',
  'moonbeam',
  'cronos',
  'fuse',
  'okexchain',
  'heco',
  'xdai',
  'aurora',
  'klaytn',
  'solana',
  'tron',
  'dogechain',
  'kava',
  'metis',
  'canto',
  'zksync',
  'linea',
  'scroll',
  'mantle',
  'sepolia',
]
