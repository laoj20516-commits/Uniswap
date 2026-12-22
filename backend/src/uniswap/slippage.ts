import { Percent } from '@laotl5342/sdk-core'
import { Currency, CurrencyAmount } from '@laotl5342/sdk-core'
import { ChainId } from '@laotl5342/sdk-core'
import { isL2ChainId } from '../constants/enabledChains.js'
import apolloClient from '../graphql/client.js';
import { gql } from '@apollo/client/core/index.js';
import { getChainFromChainId } from '../constants/chainAddresses.js';

/** v3Pool(chain, address) */
const GET_POOL_LIQUIDITY_QUERY = gql`
  query GetPoolLiquidity($chain: Chain!, $address: String!) {
    v3Pool(chain: $chain, address: $address) {
      id
      totalLiquidity { value }
      cumulativeVolume(duration: DAY) { value }
      feeTier
    }
  }
`;

/** 无 tokenDayDatas，用 token(chain, address) { market { priceHistory(duration) } } */
const GET_TOKEN_VOLATILITY_QUERY = gql`
  query GetTokenVolatility($chain: Chain!, $address: String!, $duration: HistoryDuration!) {
    token(chain: $chain, address: $address) {
      id
      market(currency: USD) {
        priceHistory(duration: $duration) {
          timestamp
          value
        }
      }
    }
  }
`;

function chainIdToChain(chainId: ChainId | number): string {
  return getChainFromChainId(Number(chainId)) ?? 'ETHEREUM';
}

// Constants extracted from the uniswap package
export const SLIPPAGE_CRITICAL_TOLERANCE = 10 // 10%
export const MAX_AUTO_SLIPPAGE_TOLERANCE = 5 // 5%
export const DEFAULT_L2_SLIPPAGE_TOLERANCE = 2.5 // 2.5%

// Types for slippage calculations
export interface SlippageConfig {
  defaultSlippageTolerance?: number
  maxSlippageTolerance?: number
  l2SlippageTolerance?: number
  criticalSlippageThreshold?: number
}

export interface SlippageCalculationParams {
  chainId: ChainId
  isL2: boolean
  customSlippageTolerance?: number
  isUSDQuote?: boolean
  isBridgeTrade?: boolean
  tokenInChainId?: ChainId
  tokenOutChainId?: ChainId
  poolId?: string
  amountIn?: string
  tokenIn?: string
  tokenOut?: string
}

export interface SlippageValidationResult {
  isValid: boolean
  warning?: 'LOW' | 'HIGH' | 'CRITICAL'
  message?: string
  recommendedSlippage?: number
}

export interface PriceImpactCalculation {
  priceImpact: number
  isHighImpact: boolean
  isCriticalImpact: boolean
  warning?: string
}

export interface DynamicSlippageParams {
  poolId: string
  amountIn: string
  tokenIn: string
  tokenOut: string
  chainId: ChainId
}

// Slippage service class
export class SlippageService {
  private config: SlippageConfig

  constructor(config: SlippageConfig = {}) {
    this.config = {
      defaultSlippageTolerance: 0.5,
      maxSlippageTolerance: 50,
      l2SlippageTolerance: DEFAULT_L2_SLIPPAGE_TOLERANCE,
      criticalSlippageThreshold: SLIPPAGE_CRITICAL_TOLERANCE,
      ...config,
    }
  }

  /**
   * Calculate dynamic slippage based on pool liquidity and token volatility
   */
  async calculateDynamicSlippage(params: DynamicSlippageParams): Promise<number> {
    try {
      const { poolId, amountIn, tokenIn, tokenOut, chainId } = params;
      const chain = chainIdToChain(chainId);

      const poolResult = await apolloClient.query({
        query: GET_POOL_LIQUIDITY_QUERY,
        variables: {
          chain,
          address: poolId.toLowerCase(),
        },
      });

      const pool = poolResult.data?.v3Pool as {
        totalLiquidity?: { value?: number };
        cumulativeVolume?: { value?: number };
      } | null;

      if (!pool) {
        return this.getRecommendedSlippage(chainId, this.isL2Chain(chainId));
      }

      const poolTVL = pool.totalLiquidity?.value ?? 0;
      const amountInUSD = parseFloat(amountIn) * await this.getTokenPrice(tokenIn, chainId);

      // 基于池子流动性计算基础滑点
      let baseSlippage = this.config.defaultSlippageTolerance!;
      
      if (poolTVL > 0) {
        const liquidityRatio = amountInUSD / poolTVL;
        if (liquidityRatio > 0.1) { // 如果交易量超过池子的 10%
          baseSlippage = Math.min(baseSlippage * 2, this.config.maxSlippageTolerance!);
        }
      }

      // 获取代币波动性数据
      const volatility = await this.calculateTokenVolatility(tokenIn, chainId);
      
      // 根据波动性调整滑点
      if (volatility > 0.1) { // 高波动性
        baseSlippage = Math.min(baseSlippage * 1.5, this.config.maxSlippageTolerance!);
      }

      return baseSlippage;
    } catch (error) {
      console.error('Error calculating dynamic slippage:', error);
      return this.getRecommendedSlippage(params.chainId, this.isL2Chain(params.chainId));
    }
  }

  /**
   * Get token price from GraphQL
   */
  private async getTokenPrice(tokenAddress: string, chainId: ChainId): Promise<number> {
    try {
      const chain = chainIdToChain(chainId);
      const result = await apolloClient.query({
        query: gql`
          query GetTokenPrice($chain: Chain!, $address: String!) {
            token(chain: $chain, address: $address) {
              market(currency: USD) { price { value } }
            }
          }
        `,
        variables: {
          chain,
          address: tokenAddress.toLowerCase(),
        },
      });

      const token = result.data?.token as { market?: { price?: { value?: number } } } | null;
      return token?.market?.price?.value ?? 0;
    } catch (error) {
      console.error('Error getting token price:', error);
      return 0;
    }
  }

  /**
   * Calculate token volatility based on price history
   */
  private async calculateTokenVolatility(tokenAddress: string, chainId: ChainId): Promise<number> {
    try {
      const chain = chainIdToChain(chainId);
      const result = await apolloClient.query({
        query: GET_TOKEN_VOLATILITY_QUERY,
        variables: {
          chain,
          address: tokenAddress.toLowerCase(),
          duration: 'DAY',
        },
      });

      const token = result.data?.token as {
        market?: { priceHistory?: Array<{ value?: number }> };
      } | null;
      const dayData = token?.market?.priceHistory ?? [];
      if (dayData.length < 2) {return 0;}

      const priceChanges: number[] = [];
      for (let i = 1; i < dayData.length; i++) {
        const currentPrice = dayData[i].value ?? 0;
        const previousPrice = dayData[i - 1].value ?? 0;
        if (previousPrice > 0) {
          priceChanges.push(Math.abs((currentPrice - previousPrice) / previousPrice));
        }
      }

      if (priceChanges.length > 0) {
        return priceChanges.reduce((sum, change) => sum + change, 0) / priceChanges.length;
      }
      return 0;
    } catch (error) {
      console.error('Error calculating token volatility:', error);
      return 0;
    }
  }

  /**
   * Check if chain is L2（与前端 isL2ChainId 一致，使用 enabledChains 的 NetworkLayer.L2 定义）
   */
  private isL2Chain(chainId: ChainId): boolean {
    return isL2ChainId(Number(chainId))
  }

  /**
   * Convert slippage tolerance to Percent object
   */
  slippageToleranceToPercent(slippage: number): Percent {
    const basisPoints = Math.round(slippage * 100)
    return new Percent(basisPoints, 10_000)
  }

  /**
   * Calculate appropriate slippage tolerance based on parameters
   */
  calculateSlippageTolerance(params: SlippageCalculationParams): number {
    const {
      customSlippageTolerance,
      isUSDQuote,
      isBridgeTrade,
      isL2,
      tokenInChainId,
      tokenOutChainId,
    } = params

    // For USD quotes or bridge trades, return undefined (no slippage applied)
    if (isUSDQuote || isBridgeTrade) {
      return 0
    }

    // Use custom slippage if provided
    if (customSlippageTolerance !== undefined) {
      return Math.min(customSlippageTolerance, this.config.maxSlippageTolerance!)
    }

    // For cross-chain trades (bridging), use higher slippage
    if (tokenInChainId && tokenOutChainId && tokenInChainId !== tokenOutChainId) {
      return this.config.l2SlippageTolerance!
    }

    // L2 chains typically need higher slippage
    if (isL2) {
      return this.config.l2SlippageTolerance!
    }

    // Default slippage for L1 chains
    return this.config.defaultSlippageTolerance!
  }

  /**
   * Validate slippage tolerance and return warnings
   */
  validateSlippageTolerance(slippage: number, autoSlippageTolerance?: number): SlippageValidationResult {
    const result: SlippageValidationResult = { isValid: true }

    // Check if slippage is too high
    if (slippage > this.config.maxSlippageTolerance!) {
      result.isValid = false
      result.warning = 'CRITICAL'
      result.message = `Slippage tolerance ${slippage}% is too high. Maximum allowed is ${this.config.maxSlippageTolerance}%`
      return result
    }

    // Check if slippage is critical
    if (slippage >= this.config.criticalSlippageThreshold!) {
      result.warning = 'CRITICAL'
      result.message = `High slippage tolerance: ${slippage}%. This may result in significant price impact.`
      return result
    }

    // Check if slippage is higher than auto slippage
    if (autoSlippageTolerance && slippage > autoSlippageTolerance) {
      result.warning = 'HIGH'
      result.message = `Custom slippage ${slippage}% is higher than recommended ${autoSlippageTolerance}%`
      result.recommendedSlippage = autoSlippageTolerance
      return result
    }

    // Check if slippage is too low
    if (slippage < 0.1) {
      result.warning = 'LOW'
      result.message = `Very low slippage tolerance: ${slippage}%. This may cause transactions to fail.`
      result.recommendedSlippage = this.config.defaultSlippageTolerance
      return result
    }

    return result
  }

  /**
   * Calculate price impact and determine if it's concerning
   */
  calculatePriceImpact(priceImpact: number): PriceImpactCalculation {
    const isHighImpact = priceImpact > 2 // 2%
    const isCriticalImpact = priceImpact > 5 // 5%

    let warning: string | undefined

    if (isCriticalImpact) {
      warning = `Critical price impact: ${priceImpact.toFixed(2)}%. This trade will significantly affect the price.`
    } else if (isHighImpact) {
      warning = `High price impact: ${priceImpact.toFixed(2)}%. Consider a smaller trade size.`
    }

    return {
      priceImpact,
      isHighImpact,
      isCriticalImpact,
      warning,
    }
  }

  /**
   * Get slippage warning color based on tolerance
   */
  getSlippageWarningColor(
    customSlippageValue: number,
    autoSlippageTolerance: number
  ): 'critical' | 'warning' | 'info' {
    if (customSlippageValue >= this.config.criticalSlippageThreshold!) {
      return 'critical'
    }
    if (customSlippageValue > autoSlippageTolerance) {
      return 'warning'
    }
    return 'info'
  }

  /**
   * Calculate minimum amount out for a given slippage tolerance
   */
  calculateMinimumAmountOut(
    amountOut: CurrencyAmount<Currency>,
    slippageTolerance: number
  ): CurrencyAmount<Currency> {
    const slippagePercent = this.slippageToleranceToPercent(slippageTolerance)
    return amountOut.subtract(amountOut.multiply(slippagePercent))
  }

  /**
   * Calculate maximum amount in for a given slippage tolerance
   */
  calculateMaximumAmountIn(
    amountIn: CurrencyAmount<Currency>,
    slippageTolerance: number
  ): CurrencyAmount<Currency> {
    const slippagePercent = this.slippageToleranceToPercent(slippageTolerance)
    return amountIn.add(amountIn.multiply(slippagePercent))
  }

  /**
   * Format slippage amount for display
   */
  formatSlippageAmount(
    amount: CurrencyAmount<Currency>,
    slippageTolerance: number,
    isExactInput: boolean
  ): string {
    const slippagePercent = this.slippageToleranceToPercent(slippageTolerance)

    if (isExactInput) {
      const maxAmount = amount.add(amount.multiply(slippagePercent))
      return maxAmount.toSignificant(6)
    } else {
      const minAmount = amount.subtract(amount.multiply(slippagePercent))
      return minAmount.toSignificant(6)
    }
  }

  /**
   * Check if slippage is auto (not custom)
   */
  isAutoSlippage(customSlippageTolerance?: number): boolean {
    return customSlippageTolerance === undefined
  }

  /**
   * Get recommended slippage for a chain
   */
  getRecommendedSlippage(_chainId: ChainId, isL2: boolean): number {
    if (isL2) {
      return this.config.l2SlippageTolerance!
    }
    return this.config.defaultSlippageTolerance!
  }
}

export function createSlippageService(config?: SlippageConfig): SlippageService {
  return new SlippageService(config)
}

export const slippageToleranceToPercent = (slippage: number): Percent => {
  const basisPoints = Math.round(slippage * 100)
  return new Percent(basisPoints, 10_000)
}

export const getSlippageWarningColor = (
  customSlippageValue: number,
  autoSlippageTolerance: number
): 'critical' | 'warning' | 'info' => {
  if (customSlippageValue >= SLIPPAGE_CRITICAL_TOLERANCE) {
    return 'critical'
  }
  if (customSlippageValue > autoSlippageTolerance) {
    return 'warning'
  }
  return 'info'
}
