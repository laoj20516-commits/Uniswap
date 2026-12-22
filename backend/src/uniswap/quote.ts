import { Percent } from '@laotl5342/sdk-core'
import { ChainId } from '@laotl5342/sdk-core'
import apolloClient from '../graphql/client.js';
import { gql } from '@apollo/client/core/index.js';
import { getCurrentTimestamp } from '../services/time-helpers/index.js';
import { getChainFromChainId } from '../constants/chainAddresses.js';

/** 与 backend schema 一致：v3PoolsForTokenPair(chain, token0, token1)，无 pools(where...) */
const GET_POOLS_FOR_PAIR_QUERY = gql`
  query GetPoolsForPair($chain: Chain!, $token0: String!, $token1: String!) {
    v3PoolsForTokenPair(chain: $chain, token0: $token0, token1: $token1) {
      id
      address
      feeTier
      totalLiquidity { value }
      cumulativeVolume(duration: DAY) { value }
      token0 {
        id
        address
        symbol
        name
        decimals
        market(currency: USD) { price { value } }
      }
      token1 {
        id
        address
        symbol
        name
        decimals
        market(currency: USD) { price { value } }
      }
    }
  }
`;

/** token(chain, address) + market(currency: USD) */
const GET_TOKEN_PRICE_QUERY = gql`
  query GetTokenPrice($chain: Chain!, $address: String!) {
    token(chain: $chain, address: $address) {
      id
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


function chainIdToChain(chainId: number): string {
  return getChainFromChainId(chainId) ?? 'ETHEREUM';
}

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
          chain: chainIdToChain(request.tokenInChainId),
          token0: request.tokenIn.toLowerCase(),
          token1: request.tokenOut.toLowerCase(),
        },
      });

      const pools = (result.data?.v3PoolsForTokenPair ?? []) as Array<{
        id?: string;
        feeTier?: number;
        totalLiquidity?: { value?: number };
        totalValueLockedUSD?: number;
      }>;
      
      if (pools.length === 0) {
        throw new Error('No pools found for the specified token pair');
      }

      const bestPool = pools[0] as { id?: string; feeTier?: number; totalLiquidity?: { value?: number }; totalValueLockedUSD?: number };
      const poolTVL = bestPool.totalValueLockedUSD ?? bestPool.totalLiquidity?.value ?? 0;

      const [tokenInPrice, tokenOutPrice] = await Promise.all([
        this.getTokenPrice(request.tokenIn, request.tokenInChainId),
        this.getTokenPrice(request.tokenOut, request.tokenOutChainId),
      ]);

      // 计算报价
      const amountIn = parseFloat(request.amount);
      const amountInUSD = amountIn * tokenInPrice;
      const amountOut = amountInUSD / tokenOutPrice;

      // 计算价格影响
      const priceImpact = this.calculatePriceImpact(amountInUSD, String(poolTVL));

      // 估算 gas 费用
      const gasEstimate = this.estimateGasCost(bestPool.feeTier ?? 3000, request.tokenInChainId);

      // 构建经典报价响应
      const classicQuote: ClassicQuote = {
        route: [{
          pool: bestPool.id,
          tokenIn: request.tokenIn,
          tokenOut: request.tokenOut,
          feeTier: bestPool.feeTier ?? 3000,
          liquidity: String(bestPool.totalLiquidity?.value ?? 0),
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
  private async getTokenPrice(tokenAddress: string, chainId: ChainId): Promise<number> {
    try {
      const chain = chainIdToChain(chainId);
      const result = await apolloClient.query({
        query: GET_TOKEN_PRICE_QUERY,
        variables: {
          chain,
          address: tokenAddress.toLowerCase(),
        },
      });

      const token = result.data?.token as { market?: { price?: { value?: number } } } | null;
      if (!token) {
        throw new Error(`Token not found: ${tokenAddress}`);
      }
      return token.market?.price?.value ?? 0;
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
    if (tvl === 0) {return 100;}
    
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
    if (feeTier === 100) {baseGas += 20000;} // 0.01%
    if (feeTier === 500) {baseGas += 10000;} // 0.05%
    if (feeTier === 3000) {baseGas += 5000;} // 0.3%
    if (feeTier === 10000) {baseGas += 0;} // 1%
    
    // 根据链调整
    if (chainId === ChainId.MAINNET) {return baseGas;}
    if (chainId === ChainId.POLYGON) {return baseGas * 0.8;}
    if (chainId === ChainId.ARBITRUM_ONE) {return baseGas * 0.6;}
    if (chainId === ChainId.OPTIMISM) {return baseGas * 0.7;}
    
    return baseGas;
  }

  /**
   * Calculate slippage tolerance based on chain and trade type
   */
  calculateSlippageTolerance(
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
