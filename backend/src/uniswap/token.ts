import { Token, Currency } from '@laotl5342/sdk-core';
import { ChainId } from '@laotl5342/sdk-core';
import apolloClient from '../graphql/client.js';
import { gql } from '@apollo/client/core/index.js';
import { TokenKey } from '../constants/tokenKeys.js';

// GraphQL 查询
const GET_TOKENS_QUERY = gql`
  query GetTokens($first: Int!, $skip: Int!) {
    tokens(first: $first, skip: $skip, orderBy: totalValueLockedUSD, orderDirection: desc) {
      id
      symbol
      name
      decimals
      totalSupply
      volume
      volumeUSD
      untrackedVolumeUSD
      feesUSD
      txCount
      poolCount
      totalValueLocked
      totalValueLockedUSD
      priceUSD
      derivedETH
    }
  }
`;

const SEARCH_TOKENS_QUERY = gql`
  query SearchTokens($query: String!, $first: Int!) {
    tokens(
      where: {
        or: [
          { symbol_contains_nocase: $query },
          { name_contains_nocase: $query },
          { id_contains_nocase: $query }
        ]
      }
      first: $first
      orderBy: totalValueLockedUSD
      orderDirection: desc
    ) {
      id
      symbol
      name
      decimals
      totalValueLockedUSD
      priceUSD
      volumeUSD
    }
  }
`;

const GET_TOKEN_BY_ADDRESS_QUERY = gql`
  query GetTokenByAddress($tokenId: ID!) {
    token(id: $tokenId) {
      id
      symbol
      name
      decimals
      totalSupply
      volumeUSD
      totalValueLockedUSD
      priceUSD
      derivedETH
      txCount
      poolCount
    }
  }
`;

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
      // 使用 GraphQL 获取代币列表
      const result = await apolloClient.query({
        query: GET_TOKENS_QUERY,
        variables: {
          first: 1000,
          skip: 0
        }
      });

      const tokens = result.data.tokens.map((token: any) => ({
        address: token.id,
        chainId: ChainId.MAINNET, // 默认主网
        decimals: token.decimals,
        symbol: token.symbol,
        name: token.name,
        totalSupply: token.totalSupply,
        priceUSD: token.priceUSD,
        totalValueLockedUSD: token.totalValueLockedUSD,
        volumeUSD: token.volumeUSD
      }));

      return {
        name: 'Uniswap Token List (GraphQL)',
        timestamp: new Date().toISOString(),
        version: { major: 1, minor: 0, patch: 0 },
        tokens: tokens as any[]
      };
    } catch (error) {
      console.error('Failed to get token list from GraphQL:', error);
      // 返回空列表作为兜底
    return {
      name: 'Uniswap Token List',
      timestamp: new Date().toISOString(),
      version: { major: 1, minor: 0, patch: 0 },
      tokens: []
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
  private tokenListProvider: TokenListProvider;
  private cachedTokens: Map<number, Token[]> = new Map();

  constructor() {
    this.tokenListProvider = new TokenListProvider();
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
      const result = await apolloClient.query({
        query: GET_TOKENS_QUERY,
        variables: {
          first: 1000,
          skip: 0
        }
      });

      const tokens = result.data.tokens.map((token: any) => ({
        address: token.id,
        chainId: chainId,
        decimals: token.decimals,
        symbol: token.symbol,
        name: token.name,
        priceUSD: token.priceUSD,
        totalValueLockedUSD: token.totalValueLockedUSD,
        volumeUSD: token.volumeUSD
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
      const result = await apolloClient.query({
        query: SEARCH_TOKENS_QUERY,
        variables: {
          query: query,
          first: limit
        }
      });

      let tokens = result.data.tokens.map((token: { id: string; decimals: number; symbol: string; name: string; priceUSD?: string; totalValueLockedUSD?: string; volumeUSD?: string }) => ({
        address: token.id,
        chainId: chainId || ChainId.MAINNET,
        decimals: token.decimals,
        symbol: token.symbol,
        name: token.name,
        priceUSD: token.priceUSD,
        totalValueLockedUSD: token.totalValueLockedUSD,
        volumeUSD: token.volumeUSD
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
      const result = await apolloClient.query({
        query: GET_TOKEN_BY_ADDRESS_QUERY,
        variables: {
          tokenId: address.toLowerCase()
        }
      });

      if (!result.data.token) {
        return null;
      }

      const token = result.data.token;
      return {
        address: token.id,
        chainId: chainId,
        decimals: token.decimals,
        symbol: token.symbol,
        name: token.name,
        priceUSD: token.priceUSD,
        totalValueLockedUSD: token.totalValueLockedUSD,
        volumeUSD: token.volumeUSD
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
