import { Token } from '@laotl5342/sdk-core';
import { ChainId } from '@laotl5342/sdk-core';
import apolloClient from '../graphql/client.js';
import { gql } from '@apollo/client/core/index.js';
import { TokenKey } from '../constants/tokenKeys.js';
import { getChainFromChainId } from '../constants/chainAddresses.js';

/** topTokens(chain, pageSize, orderBy)，Token 用 market(currency: USD) */
const GET_TOKENS_QUERY = gql`
  query GetTokens($chain: Chain!, $pageSize: Int!) {
    topTokens(chain: $chain, pageSize: $pageSize, orderBy: TOTAL_VALUE_LOCKED) {
      id
      chain
      address
      symbol
      name
      decimals
      market(currency: USD) {
        price { value }
        totalValueLocked { value }
        volume(duration: DAY) { value }
      }
    }
  }
`;

/** searchTokens(searchQuery, chains) */
const SEARCH_TOKENS_QUERY = gql`
  query SearchTokens($query: String!, $chains: [Chain!]) {
    searchTokens(searchQuery: $query, chains: $chains) {
      id
      chain
      address
      symbol
      name
      decimals
      market(currency: USD) {
        price { value }
        totalValueLocked { value }
        volume(duration: DAY) { value }
      }
    }
  }
`;

/** token(chain, address) + market(currency: USD) */
const GET_TOKEN_BY_ADDRESS_QUERY = gql`
  query GetTokenByAddress($chain: Chain!, $address: String!) {
    token(chain: $chain, address: $address) {
      id
      chain
      address
      symbol
      name
      decimals
      market(currency: USD) {
        price { value }
        totalValueLocked { value }
        volume(duration: DAY) { value }
      }
    }
  }
`;

function chainIdToChain(chainId: ChainId | number): string {
  return getChainFromChainId(Number(chainId)) ?? 'ETHEREUM';
}

// 定义 TokenList 接口
interface TokenList {
  name: string;
  timestamp: string;
  version: {
    major: number;
    minor: number;
    patch: number;
  };
  tokens: Token[];
  logoURI?: string;
  keywords?: string[];
  tags?: Record<string, any>;
}

// 定义 TokenListProvider 类
class TokenListProvider {
  async getTokenList(): Promise<TokenList> {
    try {
      const chain = chainIdToChain(ChainId.MAINNET);
      const result = await apolloClient.query({
        query: GET_TOKENS_QUERY,
        variables: {
          chain,
          pageSize: 1000,
        },
      });

      const rawTokens = (result.data?.topTokens ?? []) as Array<{
        id?: string;
        address?: string;
        decimals?: number;
        symbol?: string;
        name?: string;
        market?: {
          price?: { value?: number };
          totalValueLocked?: { value?: number };
          volume?: { value?: number };
        };
      }>;
      const tokens = rawTokens.map((token) => ({
        address: token.id ?? token.address ?? '',
        chainId: ChainId.MAINNET,
        decimals: token.decimals ?? 18,
        symbol: token.symbol ?? '',
        name: token.name ?? '',
        totalSupply: null,
        priceUSD: token.market?.price?.value != null ? String(token.market.price.value) : undefined,
        totalValueLockedUSD: token.market?.totalValueLocked?.value != null ? String(token.market.totalValueLocked.value) : undefined,
        volumeUSD: token.market?.volume?.value != null ? String(token.market.volume.value) : undefined,
      }));

      return {
        name: 'Uniswap Token List (GraphQL)',
        timestamp: new Date().toISOString(),
        version: { major: 1, minor: 0, patch: 0 },
        tokens: tokens as any[],
      };
    } catch (error) {
      console.error('Failed to get token list from GraphQL:', error);
      return {
        name: 'Uniswap Token List',
        timestamp: new Date().toISOString(),
        version: { major: 1, minor: 0, patch: 0 },
        tokens: [],
      };
    }
  }
}

export interface TokenInfo {
  address: string;
  chainId: number;
  decimals: number;
  symbol: string;
  name: string;
  logoURI?: string;
  tags?: string[];
  priceUSD?: string;
  totalValueLockedUSD?: string;
  volumeUSD?: string;
}

export interface TokenSearchParams {
  chainId?: ChainId;
  query?: string;
  limit?: number;
  includeNative?: boolean;
}

export class TokenService {
  private cachedTokens: Map<number, Token[]> = new Map();

  constructor() {
  }

  /**
   * 获取指定链上的所有 Token
   */
  async getTokens(chainId: ChainId): Promise<TokenInfo[]> {
    try {
      // 检查缓存
      if (this.cachedTokens.has(chainId)) {
        return this.cachedTokens.get(chainId)!.map(this.mapTokenToInfo);
      }

      // 使用 GraphQL 获取代币列表
      const chain = chainIdToChain(chainId);
      const result = await apolloClient.query({
        query: GET_TOKENS_QUERY,
        variables: {
          chain,
          pageSize: 1000,
        },
      });

      const rawTokens = (result.data?.topTokens ?? []) as Array<{
        id?: string;
        address?: string;
        decimals?: number;
        symbol?: string;
        name?: string;
        market?: {
          price?: { value?: number };
          totalValueLocked?: { value?: number };
          volume?: { value?: number };
        };
      }>;
      const tokens = rawTokens.map((token) => ({
        address: token.id ?? token.address ?? '',
        chainId: chainId,
        decimals: token.decimals ?? 18,
        symbol: token.symbol ?? '',
        name: token.name ?? '',
        priceUSD: token.market?.price?.value != null ? String(token.market.price.value) : undefined,
        totalValueLockedUSD: token.market?.totalValueLocked?.value != null ? String(token.market.totalValueLocked.value) : undefined,
        volumeUSD: token.market?.volume?.value != null ? String(token.market.volume.value) : undefined,
      }));

      // 缓存结果
      this.cachedTokens.set(chainId, tokens as any[]);

      return tokens;
    } catch (error) {
      console.error(`Failed to get tokens for chain ${chainId} via GraphQL:`, error);
      return [];
    }
  }

  /**
   * 搜索 Token
   */
  async searchTokens(params: TokenSearchParams): Promise<TokenInfo[]> {
    const { chainId, query = '', limit = 20, includeNative = true } = params;

    try {
      if (!query) {
        // 如果没有查询词，返回热门代币
        return await this.getPopularTokens(chainId || ChainId.MAINNET);
      }

      // 使用 GraphQL 搜索代币
      const chain = chainIdToChain(chainId ?? ChainId.MAINNET);
      const result = await apolloClient.query({
        query: SEARCH_TOKENS_QUERY,
        variables: {
          query: query,
          chains: chain ? [chain] : undefined,
        },
      });

      const rawTokens = (result.data?.searchTokens ?? []) as Array<{
        id?: string;
        address?: string;
        decimals?: number;
        symbol?: string;
        name?: string;
        market?: {
          price?: { value?: number };
          totalValueLocked?: { value?: number };
          volume?: { value?: number };
        };
      }>;
      let tokens = rawTokens.slice(0, limit).map((token) => ({
        address: token.id ?? token.address ?? '',
        chainId: chainId || ChainId.MAINNET,
        decimals: token.decimals ?? 18,
        symbol: token.symbol ?? '',
        name: token.name ?? '',
        priceUSD: token.market?.price?.value != null ? String(token.market.price.value) : undefined,
        totalValueLockedUSD: token.market?.totalValueLocked?.value != null ? String(token.market.totalValueLocked.value) : undefined,
        volumeUSD: token.market?.volume?.value != null ? String(token.market.volume.value) : undefined,
      }));

      // 过滤原生 Token
      if (!includeNative) {
        tokens = tokens.filter((token: TokenInfo) =>
          !['WETH', 'WMATIC', 'WBNB', 'WAVAX'].includes(token.symbol)
        );
      }

      return tokens;
    } catch (error) {
      console.error('Failed to search tokens via GraphQL:', error);
      return [];
    }
  }

  /**
   * 获取所有链的 Token
   */
  async getAllTokens(): Promise<TokenInfo[]> {
    const allTokens: TokenInfo[] = [];

    try {
      const supportedChains = [
        ChainId.MAINNET,
        ChainId.POLYGON,
        ChainId.ARBITRUM_ONE,
        ChainId.OPTIMISM,
        ChainId.AVALANCHE,
        ChainId.CELO,
        ChainId.BASE,
      ];

      for (const chainId of supportedChains) {
        const tokens = await this.getTokens(chainId);
        allTokens.push(...tokens);
      }
    } catch (error) {
      console.error('Failed to get all tokens:', error);
    }

    return allTokens;
  }

  /**
   * 根据地址获取 Token 信息
   */
  async getTokenByAddress(address: string, chainId: ChainId): Promise<TokenInfo | null> {
    try {
      // 使用 GraphQL 获取代币信息
      const chain = chainIdToChain(chainId);
      const result = await apolloClient.query({
        query: GET_TOKEN_BY_ADDRESS_QUERY,
        variables: {
          chain,
          address: address.toLowerCase(),
        },
      });

      const token = result.data?.token as {
        id?: string;
        address?: string;
        decimals?: number;
        symbol?: string;
        name?: string;
        market?: {
          price?: { value?: number };
          totalValueLocked?: { value?: number };
          volume?: { value?: number };
        };
      } | null;

      if (!token) {
        return null;
      }

      return {
        address: token.id ?? token.address ?? '',
        chainId: chainId,
        decimals: token.decimals ?? 18,
        symbol: token.symbol ?? '',
        name: token.name ?? '',
        priceUSD: token.market?.price?.value != null ? String(token.market.price.value) : undefined,
        totalValueLockedUSD: token.market?.totalValueLocked?.value != null ? String(token.market.totalValueLocked.value) : undefined,
        volumeUSD: token.market?.volume?.value != null ? String(token.market.volume.value) : undefined,
      };
    } catch (error) {
      console.error(`Failed to get token by address ${address} via GraphQL:`, error);
      return null;
    }
  }

  /**
   * 获取热门 Token
   */
  async getPopularTokens(chainId: ChainId): Promise<TokenInfo[]> {
    const popularSymbols: string[] = [TokenKey.USDC, TokenKey.USDT, TokenKey.DAI, TokenKey.WETH, TokenKey.WBTC, TokenKey.UNI];

    try {
      const tokens = await this.getTokens(chainId);
      return tokens.filter(token =>
        popularSymbols.includes(token.symbol)
      ).slice(0, 10);
    } catch (error) {
      console.error('Failed to get popular tokens:', error);
      return [];
    }
  }

  /**
   * 验证 Token 地址
   */
  async validateTokenAddress(address: string, chainId: ChainId): Promise<boolean> {
    try {
      const token = await this.getTokenByAddress(address, chainId);
      return token !== null;
    } catch (error) {
      console.error('Failed to validate token address:', error);
      return false;
    }
  }

  /**
   * 将 Token 对象映射为 TokenInfo
   */
  private mapTokenToInfo(token: { address: string; chainId: number; decimals: number; symbol?: string; name?: string; logoURI?: string; tags?: string[]; priceUSD?: string; totalValueLockedUSD?: string; volumeUSD?: string }): TokenInfo {
    return {
      address: token.address,
      chainId: token.chainId,
      decimals: token.decimals,
      symbol: token.symbol || 'UNKNOWN',
      name: token.name || 'Unknown Token',
      logoURI: token.logoURI,
      tags: token.tags,
      priceUSD: token.priceUSD,
      totalValueLockedUSD: token.totalValueLockedUSD,
      volumeUSD: token.volumeUSD
    };
  }

  /**
   * 清除缓存
   */
  clearCache(): void {
    this.cachedTokens.clear();
  }

  /**
   * 刷新指定链的代币数据
   */
  async refreshTokens(chainId: ChainId): Promise<void> {
    this.cachedTokens.delete(chainId);
    await this.getTokens(chainId);
  }
}

// 导出单例实例
export const tokenService = new TokenService();
