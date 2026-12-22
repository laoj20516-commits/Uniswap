import { ChainId } from '@laotl5342/sdk-core'
import apolloClient from '../graphql/client.js';
import { gql } from '@apollo/client/core/index.js';
import { getCurrentTimestamp } from '../services/time-helpers/index.js';
import { getChainFromChainId } from '../constants/chainAddresses.js';

/** 与 backend schema 一致：无 tokenDayDatas，用 token(chain, address) { market { priceHistory(duration) } } */
const GET_TOKEN_PRICE_HISTORY_QUERY = gql`
  query GetTokenPriceHistory($chain: Chain!, $address: String!, $duration: HistoryDuration!) {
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

/** 无 poolDayDatas，用 v3Pool(chain, address) { historicalVolume(duration) } */
const GET_POOL_VOLUME_QUERY = gql`
  query GetPoolVolume($chain: Chain!, $address: String!, $duration: HistoryDuration!) {
    v3Pool(chain: $chain, address: $address) {
      id
      historicalVolume(duration: $duration) {
        timestamp
        value
      }
    }
  }
`;

/** token(chain, address) + market(currency: USD).price */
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

function chainIdToChain(chainId: ChainId | number): string {
  return getChainFromChainId(Number(chainId)) ?? 'ETHEREUM';
}

// Types for chart data
export interface ChartDataPoint {
  time: number
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export interface PriceDataPoint {
  time: number
  price: number
  volume?: number
}

export interface ChartConfig {
  timeframe: '1m' | '5m' | '15m' | '1h' | '4h' | '1d' | '1w'
  limit?: number
  currency?: string
}

export interface ChartServiceConfig {
  dataApiUrl?: string
  apiKey?: string
  defaultTimeframe?: string
  maxDataPoints?: number
  cacheTimeout?: number
}

export interface ChartTheme {
  backgroundColor: string
  textColor: string
  gridColor: string
  upColor: string
  downColor: string
  borderColor: string
}

export interface ChartOptions {
  width?: number
  height?: number
  theme?: ChartTheme
  showVolume?: boolean
  showGrid?: boolean
  showLegend?: boolean
  timeVisible?: boolean
  priceScaleVisible?: boolean
}

// Chart service class
export class ChartService {
  private config: ChartServiceConfig
  private cache: Map<string, { data: any; timestamp: number }> = new Map()

  constructor(config: ChartServiceConfig) {
    this.config = {
      defaultTimeframe: '1d',
      maxDataPoints: 1000,
      cacheTimeout: 5 * 60 * 1000, // 5 minutes
      ...config,
    }
  }

  /**
   * Fetch price chart data for a token pair
   */
  async fetchPriceData(
    tokenAddress: string,
    chainId: ChainId,
    config: ChartConfig
  ): Promise<ChartDataPoint[]> {
    const cacheKey = `${tokenAddress}-${chainId}-${config.timeframe}-${config.limit || 100}`

    // Check cache first
    const cached = this.cache.get(cacheKey)
    if (cached && getCurrentTimestamp() - cached.timestamp < this.config.cacheTimeout!) {
      return cached.data
    }

    try {
      const chain = chainIdToChain(chainId);
      const result = await apolloClient.query({
        query: GET_TOKEN_PRICE_HISTORY_QUERY,
        variables: {
          chain,
          address: tokenAddress.toLowerCase(),
          duration: 'DAY',
        },
      });

      const token = result.data?.token as {
        market?: { priceHistory?: Array<{ timestamp?: number; value?: number }> };
      } | null;
      const dayData = token?.market?.priceHistory ?? [];

      const chartData: ChartDataPoint[] = (Array.isArray(dayData) ? dayData : []).map((day: { timestamp?: number; value?: number }) => ({
        time: day.timestamp ?? 0,
        open: day.value ?? 0,
        high: day.value ?? 0,
        low: day.value ?? 0,
        close: day.value ?? 0,
        volume: 0,
      }));

      // Cache the result
      this.cache.set(cacheKey, { data: chartData, timestamp: getCurrentTimestamp() })

      return chartData
    } catch (error) {
      console.error('Error fetching chart data via GraphQL:', error)
      throw error
    }
  }

  /**
   * Fetch simple price data (OHLCV)
   */
  async fetchOHLCVData(
    tokenAddress: string,
    chainId: ChainId,
    timeframe: string = '1d',
    limit: number = 100
  ): Promise<ChartDataPoint[]> {
    return this.fetchPriceData(tokenAddress, chainId, {
      timeframe: timeframe as '1m' | '5m' | '15m' | '1h' | '4h' | '1d' | '1w',
      limit
    })
  }

  /**
   * Fetch price history for a token
   */
  async fetchPriceHistory(
    tokenAddress: string,
    chainId: ChainId,
    days: number = 30
  ): Promise<PriceDataPoint[]> {
    const timeframe = this.getTimeframeForDays(days)
    const limit = Math.min(days, this.config.maxDataPoints!)

    const ohlcvData = await this.fetchOHLCVData(tokenAddress, chainId, timeframe, limit)

    return ohlcvData.map(point => ({
      time: point.time,
      price: point.close,
      volume: point.volume,
    }))
  }

  /**
   * Fetch pool chart data
   */
  async fetchPoolData(
    poolAddress: string,
    chainId: ChainId,
    config: ChartConfig
  ): Promise<ChartDataPoint[]> {
    const cacheKey = `pool-${poolAddress}-${chainId}-${config.timeframe}-${config.limit || 100}`

    // Check cache first
    const cached = this.cache.get(cacheKey)
    if (cached && getCurrentTimestamp() - cached.timestamp < this.config.cacheTimeout!) {
      return cached.data
    }

    try {
      const chain = chainIdToChain(chainId);
      const result = await apolloClient.query({
        query: GET_POOL_VOLUME_QUERY,
        variables: {
          chain,
          address: poolAddress.toLowerCase(),
          duration: 'DAY',
        },
      });

      const pool = result.data?.v3Pool as {
        historicalVolume?: Array<{ timestamp?: number; value?: number }>;
      } | null;
      const dayData = pool?.historicalVolume ?? [];

      const chartData: ChartDataPoint[] = (Array.isArray(dayData) ? dayData : []).map((day: { timestamp?: number; value?: number }) => ({
        time: day.timestamp ?? 0,
        open: day.value ?? 0,
        high: day.value ?? 0,
        low: day.value ?? 0,
        close: day.value ?? 0,
        volume: day.value ?? 0,
      }));

      // Cache the result
      this.cache.set(cacheKey, { data: chartData, timestamp: getCurrentTimestamp() })

      return chartData
    } catch (error) {
      console.error('Error fetching pool chart data via GraphQL:', error)
      throw error
    }
  }

  /**
   * Get current token price
   */
  async getTokenPrice(tokenAddress: string, chainId: ChainId): Promise<number> {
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
        throw new Error('Token not found');
      }
      return token.market?.price?.value ?? 0;
    } catch (error) {
      console.error('Error getting token price via GraphQL:', error);
      throw error;
    }
  }

  /**
   * Calculate price change percentage
   */
  calculatePriceChange(data: ChartDataPoint[]): {
    change: number
    changePercent: number
    isPositive: boolean
  } {
    if (data.length < 2) {
      return { change: 0, changePercent: 0, isPositive: false }
    }

    const firstPrice = data[0].close
    const lastPrice = data[data.length - 1].close
    const change = lastPrice - firstPrice
    const changePercent = (change / firstPrice) * 100

    return {
      change,
      changePercent,
      isPositive: change >= 0,
    }
  }

  /**
   * Calculate moving average
   */
  calculateMovingAverage(data: ChartDataPoint[], period: number): number[] {
    if (data.length < period) {
      return []
    }

    const averages: number[] = []

    for (let i = period - 1; i < data.length; i++) {
      const sum = data
        .slice(i - period + 1, i + 1)
        .reduce((acc, point) => acc + point.close, 0)
      averages.push(sum / period)
    }

    return averages
  }

  /**
   * Calculate volume-weighted average price (VWAP)
   */
  calculateVWAP(data: ChartDataPoint[]): number {
    if (data.length === 0) {return 0}

    const totalVolume = data.reduce((sum, point) => sum + point.volume, 0)
    const volumePriceSum = data.reduce((sum, point) => sum + (point.close * point.volume), 0)

    return totalVolume > 0 ? volumePriceSum / totalVolume : 0
  }

  /**
   * Get price range from data
   */
  getPriceRange(data: ChartDataPoint[]): { high: number; low: number } {
    if (data.length === 0) {return { high: 0, low: 0 }}

    const prices = data.map(point => point.close)
    return {
      high: Math.max(...prices),
      low: Math.min(...prices),
    }
  }

  /**
   * Format chart data with metadata
   */
  formatChartData(data: ChartDataPoint[], currency: string = 'USD'): {
    formatted: ChartDataPoint[]
    metadata: {
      currency: string
      dataPoints: number
      timeRange: { start: number; end: number }
      priceRange: { high: number; low: number }
    }
  } {
    const priceRange = this.getPriceRange(data)
    const timeRange = {
      start: data.length > 0 ? data[0].time : 0,
      end: data.length > 0 ? data[data.length - 1].time : 0,
    }

    return {
      formatted: data,
      metadata: {
        currency,
        dataPoints: data.length,
        timeRange,
        priceRange,
      },
    }
  }

  /**
   * Get timeframe string based on number of days
   */
  private getTimeframeForDays(days: number): string {
    if (days <= 1) {return '1d'}
    if (days <= 7) {return '1d'}
    if (days <= 30) {return '1d'}
    if (days <= 90) {return '1d'}
    return '1d'
  }

  /**
   * Clear cache
   */
  clearCache(): void {
    this.cache.clear()
  }

  /**
   * Get cache statistics
   */
  getCacheStats(): { size: number; keys: string[] } {
    return {
      size: this.cache.size,
      keys: Array.from(this.cache.keys()),
    }
  }

  /**
   * Validate chart configuration
   */
  validateChartConfig(config: ChartConfig): void {
    const validTimeframes = ['1m', '5m', '15m', '1h', '4h', '1d', '1w']
    if (!validTimeframes.includes(config.timeframe)) {
      throw new Error(`Invalid timeframe: ${config.timeframe}`)
    }

    if (config.limit && (config.limit < 1 || config.limit > this.config.maxDataPoints!)) {
      throw new Error(`Invalid limit: ${config.limit}`)
    }
  }

  /**
   * Get default theme
   */
  getDefaultTheme(): ChartTheme {
    return {
      backgroundColor: '#ffffff',
      textColor: '#333333',
      gridColor: '#e0e0e0',
      upColor: '#00c853',
      downColor: '#ff3d00',
      borderColor: '#cccccc',
    }
  }

  /**
   * Get dark theme
   */
  getDarkTheme(): ChartTheme {
    return {
      backgroundColor: '#1a1a1a',
      textColor: '#ffffff',
      gridColor: '#333333',
      upColor: '#00c853',
      downColor: '#ff3d00',
      borderColor: '#444444',
    }
  }

  /**
   * Get light theme
   */
  getLightTheme(): ChartTheme {
    return {
      backgroundColor: '#f8f9fa',
      textColor: '#212529',
      gridColor: '#dee2e6',
      upColor: '#28a745',
      downColor: '#dc3545',
      borderColor: '#adb5bd',
    }
  }
}

export function createChartService(config: ChartServiceConfig): ChartService {
  return new ChartService(config)
}

export function aggregateDataByTimeframe(
  data: ChartDataPoint[],
  timeframe: string
): ChartDataPoint[] {
  // 简单的数据聚合逻辑
  if (timeframe === '1w' && data.length > 7) {
    const weeklyData: ChartDataPoint[] = []
    for (let i = 0; i < data.length; i += 7) {
      const weekData = data.slice(i, i + 7)
      if (weekData.length > 0) {
        weeklyData.push({
          time: weekData[0].time,
          open: weekData[0].open,
          high: Math.max(...weekData.map(d => d.high)),
          low: Math.min(...weekData.map(d => d.low)),
          close: weekData[weekData.length - 1].close,
          volume: weekData.reduce((sum, d) => sum + d.volume, 0),
        })
      }
    }
    return weeklyData
  }
  return data
}

export function calculateRSI(data: ChartDataPoint[], period: number = 14): number[] {
  if (data.length < period + 1) {return []}

  const rsi: number[] = []
  let gains = 0
  let losses = 0

  // 计算初始的 gains 和 losses
  for (let i = 1; i <= period; i++) {
    const change = data[i].close - data[i - 1].close
    if (change > 0) {
      gains += change
    } else {
      losses += Math.abs(change)
    }
  }

  let avgGain = gains / period
  let avgLoss = losses / period

  // 计算第一个 RSI
  const rs = avgGain / avgLoss
  rsi.push(100 - (100 / (1 + rs)))

  // 计算剩余的 RSI
  for (let i = period + 1; i < data.length; i++) {
    const change = data[i].close - data[i - 1].close
    let currentGain = 0
    let currentLoss = 0

    if (change > 0) {
      currentGain = change
    } else {
      currentLoss = Math.abs(change)
    }

    avgGain = (avgGain * (period - 1) + currentGain) / period
    avgLoss = (avgLoss * (period - 1) + currentLoss) / period

    const rs = avgGain / avgLoss
    rsi.push(100 - (100 / (1 + rs)))
  }

  return rsi
}

export function formatPrice(price: number, decimals: number = 6): string {
  if (price === 0) {return '0'}
  if (price < 0.000001) {return '< 0.000001'}
  if (price < 0.01) {return price.toFixed(6)}
  if (price < 1) {return price.toFixed(4)}
  if (price < 100) {return price.toFixed(2)}
  return price.toFixed(0)
}
