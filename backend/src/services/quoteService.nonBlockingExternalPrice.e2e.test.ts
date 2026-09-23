/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { BigNumber } from '@ethersproject/bignumber'

const loggerStub = {
  warn: jest.fn(),
  info: jest.fn(),
  debug: jest.fn(),
  error: jest.fn(),
  http: jest.fn(),
  verbose: jest.fn(),
  silly: jest.fn(),
}

jest.mock('../utils/logger.js', () => ({
  __esModule: true,
  default: loggerStub,
  logger: loggerStub,
  getLogger: () => loggerStub,
  rawLogger: loggerStub,
  logInfo: jest.fn(),
  logWarn: jest.fn(),
  logError: jest.fn(),
  logDebug: jest.fn(),
  logHttp: jest.fn(),
  logVerbose: jest.fn(),
}))

jest.mock('../graphql/services/poolService.js', () => ({
  __esModule: true,
  getPoolsFromLocalData: jest.fn(async () => ({ v3Pools: [], v2Pools: [] })),
}))

jest.mock('../graphql/services/poolService.subgraph.js', () => ({
  __esModule: true,
  fetchPoolsFromSubgraph: jest.fn(async () => ({ v3Pools: [], v2Pools: [] })),
}))

jest.mock('./quoteService.livePoolState.js', () => ({
  __esModule: true,
  refreshPoolsStateFromChain: jest.fn(async () => undefined),
}))

jest.mock('./quoteService.poolStablecoinPreference.js', () => ({
  __esModule: true,
  filterPoolsPreferOptimismCanonicalUsdc: jest.fn(
    (_tokenInChainId: number, _tokenOutChainId: number, _tokenIn: string, _tokenOut: string, pools: unknown) => ({
      pools: pools as { v3Pools: unknown[]; v2Pools: unknown[] },
      changed: false,
      reason: 'test',
    }),
  ),
}))

jest.mock('../graphql/services/currencyService.js', () => ({
  __esModule: true,
  getPriceInUsdFromChainAndAddress: jest.fn(
    () =>
      new Promise<number>((resolve) => {
        setTimeout(() => resolve(3200), 5000)
      }),
  ),
}))

jest.mock('./quoteService.blockchain.js', () => ({
  __esModule: true,
  getCurrentBlockNumber: jest.fn(async () => '123'),
  estimateGasUsage: jest.fn(() => BigNumber.from(21000)),
  getBridgeGasEstimate: jest.fn(() => BigNumber.from(21000)),
  getGasPrice: jest.fn(async () => BigNumber.from(1)),
  getTokenInfo: jest.fn(async () => ({ decimals: 18, symbol: 'TKN', name: 'Token' })),
  getTokenPriceUSDForQuote: jest.fn(
    () =>
      new Promise<number>((resolve) => {
        setTimeout(() => resolve(1), 5000)
      }),
  ),
  fallbackBlockNumberStringForChain: jest.fn(() => '123'),
}))

jest.mock('./quoteService.calculations.js', () => ({
  __esModule: true,
  calculateGasCostInOutputToken: jest.fn(() => ({
    gasUseEstimateQuote: BigNumber.from(0),
    gasUseEstimateUSD: BigNumber.from(0),
  })),
  computeMidPriceFormatted: jest.fn(() => '0'),
}))

jest.mock('./quoteService.routeUtils.js', () => ({
  __esModule: true,
  buildRouteAndQuote: jest.fn(async () => ({ route: [], quote: '0', quoteDecimals: '18' })),
  generateRouteString: jest.fn(() => ''),
}))

jest.mock('./swapRouterEncodeService.js', () => ({
  __esModule: true,
  encodeSwapRouter02FromClassicQuote: jest.fn(async () => null),
  ensureClassicQuoteMethodParametersTo: jest.fn(() => undefined),
}))

jest.mock('./quoteService.multihop.js', () => ({
  __esModule: true,
  loadGraphPoolsForChain: jest.fn(async () => []),
  clearLocalGraphPoolCache: jest.fn(),
}))

jest.mock('./v4PoolService.js', () => ({
  __esModule: true,
  getV4PoolsForQuote: jest.fn(async () => []),
}))

import { generateQuote } from './quoteService.js'
import { estimateGasUsage, getTokenInfo, getTokenPriceUSDForQuote } from './quoteService.blockchain.js'
import { getPriceInUsdFromChainAndAddress } from '../graphql/services/currencyService.js'
import { getPoolsFromLocalData } from '../graphql/services/poolService.js'
import { fetchPoolsFromSubgraph } from '../graphql/services/poolService.subgraph.js'
import { filterPoolsPreferOptimismCanonicalUsdc } from './quoteService.poolStablecoinPreference.js'
import { buildRouteAndQuote } from './quoteService.routeUtils.js'
import { calculateGasCostInOutputToken } from './quoteService.calculations.js'

describe('generateQuote non-blocking external price dependency', () => {
  const savedEnv: Record<string, string | undefined> = {}

  beforeEach(() => {
    savedEnv.USE_LOCAL_ONLY = process.env.USE_LOCAL_ONLY
    savedEnv.QUOTE_USE_SUBGRAPH_FIRST = process.env.QUOTE_USE_SUBGRAPH_FIRST
    process.env.USE_LOCAL_ONLY = 'true'
    process.env.QUOTE_USE_SUBGRAPH_FIRST = 'false'
  })

  afterEach(() => {
    for (const key of ['USE_LOCAL_ONLY', 'QUOTE_USE_SUBGRAPH_FIRST'] as const) {
      if (savedEnv[key] === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = savedEnv[key]
      }
    }
  })

  const setupSlowExternalDeps = (): void => {
    jest.mocked(getPoolsFromLocalData).mockResolvedValue({ v3Pools: [], v2Pools: [] } as any)
    jest.mocked(fetchPoolsFromSubgraph).mockResolvedValue({ v3Pools: [], v2Pools: [] } as any)
    jest.mocked(filterPoolsPreferOptimismCanonicalUsdc).mockImplementation(
      (_a: number, _b: number, _c: string, _d: string, pools: unknown) =>
        ({
          pools: pools as { v3Pools: unknown[]; v2Pools: unknown[] },
          changed: false,
          reason: 'test',
        }) as any,
    )
    jest.mocked(buildRouteAndQuote).mockResolvedValue({ route: [], quote: '0', quoteDecimals: '18' } as any)
    jest.mocked(estimateGasUsage).mockReturnValue(BigNumber.from(21000))
    jest.mocked(calculateGasCostInOutputToken).mockReturnValue({
      gasUseEstimateQuote: BigNumber.from(0),
      gasUseEstimateUSD: BigNumber.from(0),
    } as any)
    jest.mocked(getTokenInfo).mockResolvedValue({ decimals: 18, symbol: 'TKN', name: 'Token' })
    jest.mocked(getTokenPriceUSDForQuote).mockImplementation(
      () =>
        new Promise<number>((resolve) => {
          setTimeout(() => resolve(1), 5000)
        }),
    )
    jest.mocked(getPriceInUsdFromChainAndAddress).mockImplementation(
      () =>
        new Promise<number>((resolve) => {
          setTimeout(() => resolve(3200), 5000)
        }),
    )
  }

  it('does not wait full external latency when price sources are slow', async () => {
    setupSlowExternalDeps()

    const startedAt = Date.now()

    const res = await generateQuote({
      tokenIn: '0x1111111111111111111111111111111111111111',
      tokenInChainId: 1,
      tokenOut: '0x2222222222222222222222222222222222222222',
      tokenOutChainId: 1,
      amount: '1000000000000000000',
      type: 'EXACT_INPUT',
      configs: [{ routingType: 'CLASSIC' }] as any,
    } as any)

    const elapsedMs = Date.now() - startedAt
    expect(res.routing).toBe('CLASSIC')
    // Three slow sources are 5s each; non-blocking budget (2s each) should keep total well below sequential 15s.
    expect(elapsedMs).toBeLessThan(10_000)
    expect(loggerStub.debug).toHaveBeenCalledWith(
      'quoteService',
      'generateQuote',
      'tokenOut external price skipped due to timeout/non-blocking budget',
      expect.any(Object),
    )
  }, 20_000)

  it('does not wait full external latency for EXACT_OUTPUT and skips input-side external price', async () => {
    setupSlowExternalDeps()

    const startedAt = Date.now()

    const res = await generateQuote({
      tokenIn: '0x1111111111111111111111111111111111111111',
      tokenInChainId: 1,
      tokenOut: '0x2222222222222222222222222222222222222222',
      tokenOutChainId: 1,
      amount: '1000000000000000000',
      type: 'EXACT_OUTPUT',
      configs: [{ routingType: 'CLASSIC' }] as any,
    } as any)

    const elapsedMs = Date.now() - startedAt
    expect(res.routing).toBe('CLASSIC')
    expect(elapsedMs).toBeLessThan(10_000)
    expect(loggerStub.debug).toHaveBeenCalledWith(
      'quoteService',
      'generateQuote',
      'tokenIn external price skipped due to timeout/non-blocking budget',
      expect.any(Object),
    )
  }, 20_000)
})

