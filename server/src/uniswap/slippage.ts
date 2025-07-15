import { Percent } from '@laotl5342/sdk-core'
import { Currency, CurrencyAmount } from '@laotl5342/sdk-core'
import { ChainId } from '@laotl5342/sdk-core'
import apolloClient from '../graphql/client.js';
import { gql } from '@apollo/client/core/index.js';

// GraphQL 查询
const GET_POOL_LIQUIDITY_QUERY = gql`
  query GetPoolLiquidity($poolId: ID!) {
    pool(id: $poolId) {
      id
      liquidity
      totalValueLockedUSD
      volumeUSD
      feesUSD
      token0Price
      token1Price
      feeTier
    }
  }
`;

const GET_TOKEN_VOLATILITY_QUERY = gql`
  query GetTokenVolatility($tokenId: ID!, $first: Int!) {
    tokenDayDatas(
      where: { token: $tokenId }
      first: $first
      orderBy: date
      orderDirection: desc
    ) {
      date
      priceUSD
      volumeUSD
      high
      low
    }
  }
`;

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

      // 获取池子流动性数据
      const poolResult = await apolloClient.query({
        query: GET_POOL_LIQUIDITY_QUERY,
        variables: {
          poolId: poolId.toLowerCase()
        }
      });

      if (!poolResult.data.pool) {
        return this.getRecommendedSlippage(chainId, this.isL2Chain(chainId));
      }

      const pool = poolResult.data.pool;
      const poolTVL = parseFloat(pool.totalValueLockedUSD || '0');
      const amountInUSD = parseFloat(amountIn) * await this.getTokenPrice(tokenIn);

      // 基于池子流动性计算基础滑点
      let baseSlippage = this.config.defaultSlippageTolerance!;
      
      if (poolTVL > 0) {
        const liquidityRatio = amountInUSD / poolTVL;
        if (liquidityRatio > 0.1) { // 如果交易量超过池子的 10%
          baseSlippage = Math.min(baseSlippage * 2, this.config.maxSlippageTolerance!);
        }
      }

      // 获取代币波动性数据
      const volatility = await this.calculateTokenVolatility(tokenIn);
      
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
  private async getTokenPrice(tokenAddress: string): Promise<number> {
    try {
      const result = await apolloClient.query({
        query: gql`
          query GetTokenPrice($tokenId: ID!) {
            token(id: $tokenId) {
              priceUSD
            }
          }
        `,
        variables: {
          tokenId: tokenAddress.toLowerCase()
        }
      });

      return parseFloat(result.data.token?.priceUSD || '0');
    } catch (error) {
      console.error('Error getting token price:', error);
      return 0;
    }
  }

  /**
   * Calculate token volatility based on price history
   */
  private async calculateTokenVolatility(tokenAddress: string): Promise<number> {
    try {
      const result = await apolloClient.query({
        query: GET_TOKEN_VOLATILITY_QUERY,
        variables: {
          tokenId: tokenAddress.toLowerCase(),
          first: 7 // 7 days
        }
      });

      const dayData = result.data.tokenDayDatas;
      if (dayData.length < 2) return 0;

      // 计算价格变化率
      const priceChanges: number[] = [];
      for (let i = 1; i < dayData.length; i++) {
        const currentPrice = parseFloat(dayData[i].priceUSD || '0');
        const previousPrice = parseFloat(dayData[i - 1].priceUSD || '0');
        if (previousPrice > 0) {
          priceChanges.push(Math.abs((currentPrice - previousPrice) / previousPrice));
        }
      }

      // 计算平均波动性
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
   * Check if chain is L2
   */
  private isL2Chain(chainId: ChainId): boolean {
    const l2Chains = [
      ChainId.POLYGON,
      ChainId.ARBITRUM_ONE,
      ChainId.OPTIMISM,
      ChainId.AVALANCHE,
      ChainId.BASE,
      ChainId.CELO
    ];
    return l2Chains.includes(chainId);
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
  getRecommendedSlippage(chainId: ChainId, isL2: boolean): number {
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
