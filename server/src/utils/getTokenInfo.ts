import axios from 'axios';
import { ethers } from 'ethers';

// ERC20 合约 ABI (只包含基础方法)
const ERC20_ABI = [
  'function name() view returns (string)',
  'function symbol() view returns (string)',
  'function decimals() view returns (uint8)',
  'function totalSupply() view returns (uint256)',
];

// CoinGecko API
const COINGECKO_API = 'https://api.coingecko.com/api/v3';

// 链 ID 到 CoinGecko 平台 ID 的映射
const CHAIN_TO_PLATFORM: { [key: string]: string } = {
  'ethereum': 'ethereum',
  'polygon': 'polygon-pos',
  'bsc': 'binance-smart-chain',
  'arbitrum': 'arbitrum-one',
  'optimism': 'optimistic-ethereum',
  'base': 'base',
  'avalanche': 'avalanche',
  'celo': 'celo',
  'polygon_zkevm': 'polygon-zkevm',
  'bsc_testnet': 'binance-smart-chain-testnet',
  'sepolia': 'ethereum',
  'goerli': 'ethereum',
};

export interface TokenInfo {
  address: string;
  symbol: string;
  name: string;
  decimals: number;
  logoUrl?: string;
  price?: number;
  marketCap?: number;
  volume24h?: number;
}

// 从 CoinGecko 获取 token 信息
async function getTokenFromCoinGecko(chain: string, address: string): Promise<TokenInfo | null> {
  try {
    const platform = CHAIN_TO_PLATFORM[chain.toLowerCase()];
    if (!platform) {
      console.log(`[COINGECKO] Unsupported chain: ${chain}`);
      return null;
    }

    const response = await axios.get(`${COINGECKO_API}/coins/${platform}/contract/${address.toLowerCase()}`, {
      timeout: 5000,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      }
    });

    const data = response.data;
    return {
      address: address.toLowerCase(),
      symbol: data.symbol?.toUpperCase() || 'UNKNOWN',
      name: data.name || 'Unknown Token',
      decimals: data.detail_platforms?.[platform]?.decimal_place || 18,
      logoUrl: data.image?.large || data.image?.small,
      price: data.market_data?.current_price?.usd,
      marketCap: data.market_data?.market_cap?.usd,
      volume24h: data.market_data?.total_volume?.usd,
    };
  } catch (error: any) {
    console.log(`[COINGECKO] Failed to fetch token ${address} on ${chain}:`, error.message);
    return null;
  }
}

// 从链上合约获取 token 信息
async function getTokenFromChain(chain: string, address: string): Promise<TokenInfo | null> {
  try {
    // 这里需要根据你的 RPC 配置来获取 provider
    // 暂时返回 null，实际使用时需要配置 RPC 端点
    console.log(`[CHAIN] Chain reading not configured for ${chain}:${address}`);
    return null;
  } catch (error: any) {
    console.log(`[CHAIN] Failed to read token ${address} on ${chain}:`, error.message);
    return null;
  }
}

// 主函数：多级兜底获取 token 信息
export async function getTokenInfo(chain: string, address: string): Promise<TokenInfo | null> {
  const lowerAddress = address.toLowerCase();

  // 1. 尝试 CoinGecko (免费，60 req/min)
  console.log(`[TOKEN] Fetching ${chain}:${lowerAddress} from CoinGecko...`);
  const coinGeckoData = await getTokenFromCoinGecko(chain, lowerAddress);
  if (coinGeckoData) {
    console.log(`[TOKEN] ✅ Found in CoinGecko: ${coinGeckoData.symbol}`);
    return coinGeckoData;
  }

  // 2. 尝试链上读取 (需要 RPC 配置)
  console.log(`[TOKEN] Trying chain reading for ${chain}:${lowerAddress}...`);
  const chainData = await getTokenFromChain(chain, lowerAddress);
  if (chainData) {
    console.log(`[TOKEN] ✅ Found on chain: ${chainData.symbol}`);
    return chainData;
  }

  // 3. 返回基础信息 (兜底)
  console.log(`[TOKEN] ⚠️ Using fallback for ${chain}:${lowerAddress}`);
  return {
    address: lowerAddress,
    symbol: 'UNKNOWN',
    name: 'Unknown Token',
    decimals: 18,
  };
}

// 批量获取多个 token 信息
export async function getMultipleTokenInfo(chain: string, addresses: string[]): Promise<TokenInfo[]> {
  const results: TokenInfo[] = [];

  for (const address of addresses) {
    try {
      const tokenInfo = await getTokenInfo(chain, address);
      if (tokenInfo) {
        results.push(tokenInfo);
      }
    } catch (error) {
      console.error(`[TOKEN] Error fetching ${address}:`, error);
    }
  }

  return results;
}
