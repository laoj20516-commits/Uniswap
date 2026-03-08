import { Percent } from '@laotl5342/sdk-core'
import { Currency, CurrencyAmount } from '@laotl5342/sdk-core'
import { ChainId } from '@laotl5342/sdk-core'
import apolloClient from '../graphql/client.js';
import { gql } from '@apollo/client/core/index.js';
import { getCurrentTimestamp } from '../services/time-helpers/index.js';

// GraphQL 查询
const GET_POOLS_FOR_PAIR_QUERY = gql`
  query GetPoolsForPair($token0: String!, $token1: String!, $first: Int!) {
    pools(
      where: {
        and: [
          { token0_in: [$token0, $token1] },
          { token1_in: [$token0, $token1] }
        ]
      }
      first: $first
      orderBy: totalValueLockedUSD
      orderDirection: desc
    ) {
      id
      token0 {
        id
        symbol
        name
        decimals
        priceUSD
      }
      token1 {
        id
        symbol
        name
        decimals
        priceUSD
      }
      feeTier
      liquidity
      sqrtPrice
      tick
      token0Price
      token1Price
      volumeUSD
      feesUSD
      totalValueLockedUSD
      txCount
    }
  }
`;

const GET_TOKEN_PRICE_QUERY = gql`
  query GetTokenPrice($tokenId: ID!) {
    token(id: $tokenId) {
      id
      symbol
      name
      decimals
      priceUSD
      derivedETH
      totalValueLockedUSD
      volumeUSD
    }
  }
`;

const GET_POOL_DATA_QUERY = gql`
  query GetPoolData($poolId: ID!) {
    pool(id: $poolId) {
      id
      token0 {
        id
        symbol
        name
        decimals
        priceUSD
      }
      token1 {
        id
        symbol
        name
        decimals
        priceUSD
      }
      feeTier
      liquidity
      sqrtPrice
      tick
      token0Price
      token1Price
      volumeUSD
      feesUSD
      totalValueLockedUSD
      txCount
    }
  }
`;

// Types extracted from the uniswap package
export interface QuoteRequest {
  tokenInChainId: ChainId
  tokenOutChainId: ChainId
  tokenIn: string
  tokenOut: string
  amount: string
  type: 'EXACT_INPUT' | 'EXACT_OUTPUT'
  slippageTolerance?: number
  autoSlippage?: 'DEFAULT'
  routingPreference?: 'BEST_PRICE' | 'FASTEST'
  protocols?: string[]
  hooksOptions?: string
  recipient?: string
  deadline?: number
}

export interface QuoteResponse {
  quote: any // Will be discriminated by routing type
  routing: string
  requestId?: string
}

export interface ClassicQuote {
  route: any[]
  gasUseEstimate: string
  gasUseEstimateQuote: string
  gasUseEstimateUSD: string
  gasCosts: any[]
  quote: string
  quoteGasAdjusted: string
  priceImpact: string
  slippage: number
  portionBips: number
  portionAmount: string
  portionAmountRecipient: string
  blockNumber: string
}

export interface DutchQuoteV2 {
  quoteId: string
  requestId: string
  portionBips: number
  portionAmount: string
  portionAmountRecipient: string
  slippageTolerance: number
  gasUseEstimate: string
  gasUseEstimateQuote: string
  gasUseEstimateUSD: string
  gasCosts: any[]
  quote: string
  quoteGasAdjusted: string
  priceImpact: string
  blockNumber: string
}

export interface BridgeQuote {
  quoteId: string
  requestId: string
  portionBips: number
  portionAmount: string
  portionAmountRecipient: string
  quote: string
  quoteGasAdjusted: string
  priceImpact: string
  blockNumber: string
}

export type DiscriminatedQuoteResponse =
  | ClassicQuoteResponse
  | DutchQuoteResponse
  | BridgeQuoteResponse

export interface ClassicQuoteResponse extends QuoteResponse {
  quote: ClassicQuote
  routing: 'CLASSIC'
}

export interface DutchQuoteResponse extends QuoteResponse {
  quote: DutchQuoteV2
  routing: 'DUTCH_V2'
}

export interface BridgeQuoteResponse extends QuoteResponse {
  quote: BridgeQuote
  routing: 'BRIDGE'
}

// Configuration
export interface QuoteServiceConfig {
  tradingApiUrl?: string
  tradingApiKey?: string
  defaultSlippageTolerance?: number
  maxSlippageTolerance?: number
}

// Quote service class
export class QuoteService {
  private config: QuoteServiceConfig

  constructor(config: QuoteServiceConfig) {
    this.config = config
  }

  /**
   * Fetch a quote using GraphQL
   */
  async fetchQuote(request: QuoteRequest): Promise<DiscriminatedQuoteResponse> {
    try {
      // 验证请求参数
      this.validateQuoteRequest(request);

      // 使用 GraphQL 获取池子数据
      const result = await apolloClient.query({
        query: GET_POOLS_FOR_PAIR_QUERY,
        variables: {
          token0: request.tokenIn.toLowerCase(),
          token1: request.tokenOut.toLowerCase(),
          first: 10
        }
      });

      const pools = result.data.pools;
      
      if (pools.length === 0) {
        throw new Error('No pools found for the specified token pair');
      }

      // 选择最佳池子（基于流动性）
      const bestPool = pools[0];
      
      // 获取代币价格
      const [tokenInPrice, tokenOutPrice] = await Promise.all([
        this.getTokenPrice(request.tokenIn),
        this.getTokenPrice(request.tokenOut)
      ]);

      // 计算报价
      const amountIn = parseFloat(request.amount);
      const amountInUSD = amountIn * tokenInPrice;
      const amountOut = amountInUSD / tokenOutPrice;

      // 计算价格影响
      const priceImpact = this.calculatePriceImpact(amountInUSD, bestPool.totalValueLockedUSD);

      // 估算 gas 费用
      const gasEstimate = this.estimateGasCost(bestPool.feeTier, request.tokenInChainId);

      // 构建经典报价响应
      const classicQuote: ClassicQuote = {
        route: [{
          pool: bestPool.id,
          tokenIn: request.tokenIn,
          tokenOut: request.tokenOut,
          feeTier: bestPool.feeTier,
          liquidity: bestPool.liquidity
        }],
        gasUseEstimate: gasEstimate.toString(),
        gasUseEstimateQuote: (gasEstimate * tokenInPrice).toString(),
        gasUseEstimateUSD: (gasEstimate * tokenInPrice).toString(),
        gasCosts: [{
          type: 'SWAP',
          estimate: gasEstimate.toString(),
          cost: (gasEstimate * tokenInPrice).toString()
        }],
        quote: amountOut.toString(),
        quoteGasAdjusted: (amountOut - (gasEstimate * tokenOutPrice)).toString(),
        priceImpact: priceImpact.toString(),
        slippage: request.slippageTolerance || this.config.defaultSlippageTolerance || 0.5,
        portionBips: 0,
        portionAmount: '0',
        portionAmountRecipient: request.recipient || '',
        blockNumber: getCurrentTimestamp().toString()
      };

      const response: ClassicQuoteResponse = {
        quote: classicQuote,
        routing: 'CLASSIC',
        requestId: `graphql-${getCurrentTimestamp()}`
      };

      return response;
    } catch (error) {
      console.error('Error fetching quote via GraphQL:', error);
      throw error;
    }
  }

  /**
   * Get token price from GraphQL
   */
  private async getTokenPrice(tokenAddress: string): Promise<number> {
    try {
      const result = await apolloClient.query({
        query: GET_TOKEN_PRICE_QUERY,
        variables: {
          tokenId: tokenAddress.toLowerCase()
        }
      });

      if (!result.data.token) {
        throw new Error(`Token not found: ${tokenAddress}`);
      }

      return parseFloat(result.data.token.priceUSD || '0');
    } catch (error) {
      console.error('Error getting token price:', error);
      return 0;
    }
  }

  /**
   * Calculate price impact
   */
  private calculatePriceImpact(amountInUSD: number, poolTVL: string): number {
    const tvl = parseFloat(poolTVL || '0');
    if (tvl === 0) return 100;
    
    const impact = (amountInUSD / tvl) * 100;
    return Math.min(impact, 100);
  }

  /**
   * Estimate gas cost based on fee tier and chain
   */
  private estimateGasCost(feeTier: number, chainId: ChainId): number {
    // 基础 gas 估算
    let baseGas = 150000; // 基础 swap gas
    
    // 根据费率调整
    if (feeTier === 100) baseGas += 20000; // 0.01%
    if (feeTier === 500) baseGas += 10000; // 0.05%
    if (feeTier === 3000) baseGas += 5000; // 0.3%
    if (feeTier === 10000) baseGas += 0; // 1%
    
    // 根据链调整
    if (chainId === ChainId.MAINNET) return baseGas;
    if (chainId === ChainId.POLYGON) return baseGas * 0.8;
    if (chainId === ChainId.ARBITRUM_ONE) return baseGas * 0.6;
    if (chainId === ChainId.OPTIMISM) return baseGas * 0.7;
    
    return baseGas;
  }

  /**
   * Calculate slippage tolerance based on chain and trade type
   */
  calculateSlippageTolerance(
    chainId: ChainId,
    isL2: boolean,
    customSlippage?: number
  ): number {
    if (customSlippage !== undefined) {
      return Math.min(customSlippage, this.config.maxSlippageTolerance || 50)
    }

    // L2 chains typically need higher slippage
    if (isL2) {
      return 2.5 // 2.5% default for L2
    }

    return this.config.defaultSlippageTolerance || 0.5 // 0.5% default for L1
  }

  /**
   * Validate quote request parameters
   */
  validateQuoteRequest(request: QuoteRequest): void {
    if (!request.tokenIn || !request.tokenOut) {
      throw new Error('Token addresses are required')
    }

    if (!request.amount || request.amount === '0') {
      throw new Error('Amount must be greater than 0')
    }

    if (request.tokenInChainId !== request.tokenOutChainId) {
      // Bridge trade - validate bridge-specific requirements
      if (!request.recipient) {
        throw new Error('Recipient is required for bridge trades')
      }
    }

    const slippage = request.slippageTolerance || this.config.defaultSlippageTolerance || 0.5
    if (slippage > (this.config.maxSlippageTolerance || 50)) {
      throw new Error(`Slippage tolerance too high: ${slippage}%`)
    }
  }

  /**
   * Convert slippage tolerance to Percent object
   */
  slippageToleranceToPercent(slippage: number): Percent {
    const basisPoints = Math.round(slippage * 100)
    return new Percent(basisPoints, 10_000)
  }

  /**
   * Check if quote is a classic quote (non-UniswapX)
   */
  isClassicQuote(quote: any): quote is ClassicQuote {
    return quote && 'route' in quote
  }

  /**
   * Check if quote is a bridge quote
   */
  isBridgeQuote(quote: any): quote is BridgeQuote {
    return quote && 'quoteId' in quote && !('route' in quote)
  }

  /**
   * Get quote amount from response
   */
  getQuoteAmount(quoteResponse: DiscriminatedQuoteResponse): string {
    if (this.isClassicQuote(quoteResponse.quote)) {
      return quoteResponse.quote.quote
    }
    return quoteResponse.quote.quote
  }

  /**
   * Get price impact from response
   */
  getPriceImpact(quoteResponse: DiscriminatedQuoteResponse): number {
    const priceImpactStr = quoteResponse.quote.priceImpact
    return parseFloat(priceImpactStr) || 0
  }

  /**
   * Get gas estimate from response
   */
  getGasEstimate(quoteResponse: DiscriminatedQuoteResponse): string {
    if (this.isBridgeQuote(quoteResponse.quote)) {
      return '0' // Bridge quotes don't have gas estimates
    }
    return quoteResponse.quote.gasUseEstimate || '0'
  }

  /**
   * Get gas estimate in USD from response
   */
  getGasEstimateUSD(quoteResponse: DiscriminatedQuoteResponse): string {
    if (this.isBridgeQuote(quoteResponse.quote)) {
      return '0' // Bridge quotes don't have gas estimates
    }
    return quoteResponse.quote.gasUseEstimateUSD || '0'
  }
}

export function createQuoteService(config: QuoteServiceConfig): QuoteService {
  return new QuoteService(config)
}
