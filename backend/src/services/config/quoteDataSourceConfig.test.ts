import { afterEach, describe, expect, it } from '@jest/globals'

import {
  isLocalAnvilForkExclusiveQuoteMode,
  shouldAttachGasEstimatesOnQuoteResponse,
  shouldPreferLiveRpcForQuotes,
  shouldSkipOnChainPoolRefreshForQuote,
  shouldSkipSwapGasSimulationForQuote,
  shouldSkipSwapRouter02EnrichmentWhenUniversalRouterPresent,
  getSlowRouteBuildingWarnThresholdMs,
  shouldUseLocalGenerateQuoteWithoutSor,
  shouldUseAnvilE2eQuoteBatchThrottling,
  shouldUseQuoteFieldGasEstimatesOnly,
  shouldUseSubgraphFirstForQuote,
  getQuotePoolRefreshConcurrency,
  getQuotePoolRefreshMaxPools,
  getQuoteRequestDeadlineMs,
  getRemainingQuoteHandlerBudgetMs,
  getSorEscalationTimeoutMs,
  getUniswapXQuoteAttemptBudgetMs,
  MIN_SOR_ESCALATION_BUDGET_MS,
  DEFAULT_UNISWAPX_QUOTE_ATTEMPT_SHARE,
} from './quoteDataSourceConfig.js'

describe('quoteDataSourceConfig', () => {
  const env = process.env

  afterEach(() => {
    process.env = { ...env }
  })

  function disableAnvilExclusiveQuoteMode(): void {
    delete process.env.REACT_APP_LOCAL_ANVIL_FORK
    delete process.env.RPC_LOCAL_NODE_EXCLUSIVE
  }

  it('should use subgraph first when QUOTE_USE_SUBGRAPH_FIRST=true and not USE_LOCAL_ONLY', () => {
    disableAnvilExclusiveQuoteMode()
    process.env.USE_LOCAL_ONLY = 'false'
    process.env.QUOTE_USE_SUBGRAPH_FIRST = 'true'
    expect(shouldUseSubgraphFirstForQuote()).toBe(true)
  })

  it('should not use subgraph first when USE_LOCAL_ONLY=true', () => {
    process.env.USE_LOCAL_ONLY = 'true'
    process.env.QUOTE_USE_SUBGRAPH_FIRST = 'true'
    expect(shouldUseSubgraphFirstForQuote()).toBe(false)
  })

  it('should prefer live RPC when subgraph-first is active', () => {
    disableAnvilExclusiveQuoteMode()
    process.env.USE_LOCAL_ONLY = 'false'
    process.env.QUOTE_USE_SUBGRAPH_FIRST = 'true'
    delete process.env.QUOTE_PREFER_LIVE_RPC
    expect(shouldPreferLiveRpcForQuotes()).toBe(true)
  })

  it('should honor explicit QUOTE_PREFER_LIVE_RPC=false', () => {
    process.env.USE_LOCAL_ONLY = 'false'
    process.env.QUOTE_USE_SUBGRAPH_FIRST = 'true'
    process.env.QUOTE_PREFER_LIVE_RPC = 'false'
    expect(shouldPreferLiveRpcForQuotes()).toBe(false)
  })

  it('should skip on-chain pool refresh when subgraph-first by default', () => {
    disableAnvilExclusiveQuoteMode()
    process.env.USE_LOCAL_ONLY = 'false'
    process.env.QUOTE_USE_SUBGRAPH_FIRST = 'true'
    expect(shouldSkipOnChainPoolRefreshForQuote()).toBe(true)
  })

  it('should skip swap gas simulation when subgraph-first by default', () => {
    disableAnvilExclusiveQuoteMode()
    process.env.USE_LOCAL_ONLY = 'false'
    process.env.QUOTE_USE_SUBGRAPH_FIRST = 'true'
    expect(shouldSkipSwapGasSimulationForQuote()).toBe(true)
  })

  it('should use local generateQuote without SOR only when QUOTE_LOCAL_FIRST or provider=local', () => {
    disableAnvilExclusiveQuoteMode()
    process.env.UNISWAP_API_KEY = 'test-key'
    process.env.USE_LOCAL_ONLY = 'false'
    process.env.QUOTE_USE_SUBGRAPH_FIRST = 'true'
    delete process.env.QUOTE_FORCE_ALPHA_ROUTER
    delete process.env.QUOTE_LOCAL_FIRST
    delete process.env.UNIFIED_ROUTING_QUOTE_PROVIDER
    expect(shouldUseLocalGenerateQuoteWithoutSor()).toBe(false)

    process.env.QUOTE_LOCAL_FIRST = 'true'
    expect(shouldUseLocalGenerateQuoteWithoutSor()).toBe(true)

    delete process.env.QUOTE_LOCAL_FIRST
    process.env.UNIFIED_ROUTING_QUOTE_PROVIDER = 'local'
    expect(shouldUseLocalGenerateQuoteWithoutSor()).toBe(true)
  })

  it('should honor QUOTE_SLOW_ROUTE_BUILD_MS for slow route warn threshold', () => {
    delete process.env.QUOTE_SLOW_ROUTE_BUILD_MS
    process.env.NODE_ENV = 'production'
    expect(getSlowRouteBuildingWarnThresholdMs()).toBe(500)
    process.env.NODE_ENV = 'development'
    expect(getSlowRouteBuildingWarnThresholdMs()).toBe(3000)
    process.env.QUOTE_SLOW_ROUTE_BUILD_MS = '2000'
    expect(getSlowRouteBuildingWarnThresholdMs()).toBe(2000)
  })

  it('should use quote-field gasEstimates only for probe sender', () => {
    process.env.USE_LOCAL_ONLY = 'false'
    process.env.QUOTE_USE_SUBGRAPH_FIRST = 'true'
    expect(shouldUseQuoteFieldGasEstimatesOnly()).toBe(false)
    expect(shouldUseQuoteFieldGasEstimatesOnly('0x1234567890123456789012345678901234567890')).toBe(false)
    expect(shouldUseQuoteFieldGasEstimatesOnly('0x0000000000000000000000000000000000000002')).toBe(true)
    process.env.QUOTE_USE_SUBGRAPH_FIRST = 'false'
    expect(shouldUseQuoteFieldGasEstimatesOnly('0x0000000000000000000000000000000000000002')).toBe(true)
  })

  it('should use on-chain Anvil fork quotes when RPC_LOCAL_NODE_EXCLUSIVE is set', () => {
    process.env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
    process.env.RPC_LOCAL_NODE_EXCLUSIVE = '1'
    process.env.UNISWAP_API_KEY = ''
    process.env.USE_LOCAL_ONLY = 'false'
    process.env.QUOTE_USE_SUBGRAPH_FIRST = 'true'
    delete process.env.QUOTE_ANVIL_SKIP_ONCHAIN_POOL_REFRESH
    delete process.env.QUOTE_ANVIL_LOCAL_FIRST
    delete process.env.QUOTE_ANVIL_E2E_FAST_PATH
    expect(isLocalAnvilForkExclusiveQuoteMode()).toBe(true)
    expect(shouldPreferLiveRpcForQuotes()).toBe(false)
    // Refresh on by default so fork pool state is current for classic swap quotes.
    expect(shouldSkipOnChainPoolRefreshForQuote()).toBe(false)
    expect(shouldSkipSwapGasSimulationForQuote()).toBe(true)
    expect(shouldUseAnvilE2eQuoteBatchThrottling()).toBe(true)
    // Local-first by default — avoid AlphaRouter saturating Anvil during Permit2 E2E.
    expect(shouldUseLocalGenerateQuoteWithoutSor()).toBe(true)
  })

  it('should honor QUOTE_ANVIL_LOCAL_FIRST=false to keep AlphaRouter on Anvil', () => {
    process.env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
    process.env.RPC_LOCAL_NODE_EXCLUSIVE = '1'
    process.env.QUOTE_ANVIL_LOCAL_FIRST = 'false'
    expect(shouldUseLocalGenerateQuoteWithoutSor()).toBe(false)
  })

  it('should honor QUOTE_ANVIL_SKIP_ONCHAIN_POOL_REFRESH=true on Anvil fork', () => {
    process.env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
    process.env.RPC_LOCAL_NODE_EXCLUSIVE = '1'
    process.env.QUOTE_ANVIL_SKIP_ONCHAIN_POOL_REFRESH = 'true'
    expect(shouldSkipOnChainPoolRefreshForQuote()).toBe(true)
  })

  it('should honor QUOTE_ANVIL_SKIP_ONCHAIN_POOL_REFRESH=false on Anvil fork', () => {
    process.env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
    process.env.RPC_LOCAL_NODE_EXCLUSIVE = '1'
    process.env.QUOTE_ANVIL_SKIP_ONCHAIN_POOL_REFRESH = 'false'
    expect(shouldSkipOnChainPoolRefreshForQuote()).toBe(false)
  })

  it('should skip SwapRouter02 enrichment when Universal Router present by default', () => {
    delete process.env.REACT_APP_LOCAL_ANVIL_FORK
    delete process.env.RPC_LOCAL_NODE_EXCLUSIVE
    delete process.env.QUOTE_SKIP_SWAPROUTER02_ENRICH_WHEN_UR
    expect(shouldSkipSwapRouter02EnrichmentWhenUniversalRouterPresent()).toBe(true)
    process.env.QUOTE_SKIP_SWAPROUTER02_ENRICH_WHEN_UR = 'false'
    expect(shouldSkipSwapRouter02EnrichmentWhenUniversalRouterPresent()).toBe(false)
  })

  it('should expose bounded pool refresh concurrency and max pools', () => {
    delete process.env.QUOTE_POOL_REFRESH_CONCURRENCY
    delete process.env.QUOTE_POOL_REFRESH_MAX_POOLS
    delete process.env.REACT_APP_LOCAL_ANVIL_FORK
    delete process.env.RPC_LOCAL_NODE_EXCLUSIVE
    expect(getQuotePoolRefreshConcurrency()).toBe(8)
    expect(getQuotePoolRefreshMaxPools()).toBe(48)
    process.env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
    process.env.RPC_LOCAL_NODE_EXCLUSIVE = '1'
    expect(getQuotePoolRefreshConcurrency()).toBe(4)
    expect(getQuotePoolRefreshMaxPools()).toBe(24)
  })

  it('should skip quote gasEstimates on Anvil fork by default', () => {
    process.env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
    process.env.RPC_LOCAL_NODE_EXCLUSIVE = '1'
    process.env.QUOTE_ATTACH_GAS_ESTIMATES = 'true'
    delete process.env.QUOTE_ANVIL_ATTACH_GAS_ESTIMATES
    expect(shouldAttachGasEstimatesOnQuoteResponse()).toBe(false)
  })

  it('should attach quote gasEstimates on production when QUOTE_ATTACH_GAS_ESTIMATES unset', () => {
    delete process.env.REACT_APP_LOCAL_ANVIL_FORK
    delete process.env.RPC_LOCAL_NODE_EXCLUSIVE
    process.env.USE_LOCAL_ONLY = 'false'
    delete process.env.QUOTE_ATTACH_GAS_ESTIMATES
    expect(shouldAttachGasEstimatesOnQuoteResponse()).toBe(true)
  })

  it('should keep quote request deadline under frontend Trading API axios budget', () => {
    delete process.env.QUOTE_REQUEST_DEADLINE_MS
    delete process.env.PLAYWRIGHT_E2E
    delete process.env.IS_E2E_TEST
    expect(getQuoteRequestDeadlineMs()).toBe(8500)
    expect(getQuoteRequestDeadlineMs()).toBeLessThan(10_000)
  })

  it('should honor QUOTE_REQUEST_DEADLINE_MS override', () => {
    process.env.QUOTE_REQUEST_DEADLINE_MS = '6000'
    expect(getQuoteRequestDeadlineMs()).toBe(6000)
  })

  it('should raise quote request deadline under Playwright E2E client budget', () => {
    delete process.env.QUOTE_REQUEST_DEADLINE_MS
    process.env.PLAYWRIGHT_E2E = '1'
    expect(getQuoteRequestDeadlineMs()).toBe(18_500)
    expect(getQuoteRequestDeadlineMs()).toBeLessThan(20_000)
  })

  it('should cap SOR escalation timeout under quote request deadline', () => {
    delete process.env.ALPHA_ROUTER_TIMEOUT_MS
    process.env.QUOTE_REQUEST_DEADLINE_MS = '8500'
    const capped = getSorEscalationTimeoutMs()
    expect(capped).toBeGreaterThanOrEqual(MIN_SOR_ESCALATION_BUDGET_MS)
    expect(capped).toBeLessThanOrEqual(8500 - 1500)
    expect(capped).toBeLessThan(35_000)
  })

  it('should return 0 SOR escalation budget when deadline already elapsed', () => {
    expect(getSorEscalationTimeoutMs(performance.now() - 1_000)).toBe(0)
  })

  it('should leave reserve headroom under an explicit deadlineAt', () => {
    delete process.env.ALPHA_ROUTER_TIMEOUT_MS
    const deadlineAt = performance.now() + 8_500
    const capped = getSorEscalationTimeoutMs(deadlineAt)
    expect(capped).toBeGreaterThanOrEqual(MIN_SOR_ESCALATION_BUDGET_MS)
    // Default reserve 1500ms so catch + QuoteResponse mapping finish under withServiceDeadline.
    expect(capped).toBeLessThanOrEqual(8_500 - 1_500 + 50)
  })

  it('should cap UniswapX attempt budget so CLASSIC fallback keeps majority of SLA', () => {
    delete process.env.QUOTE_UNISWAPX_ATTEMPT_MAX_MS
    delete process.env.QUOTE_UNISWAPX_ATTEMPT_BUDGET_SHARE
    process.env.QUOTE_REQUEST_DEADLINE_MS = '8500'
    const handlerDeadlineAt = performance.now() + 8_500
    const uniswapXBudget = getUniswapXQuoteAttemptBudgetMs(handlerDeadlineAt)
    expect(uniswapXBudget).toBeGreaterThanOrEqual(500)
    expect(uniswapXBudget).toBeLessThanOrEqual(Math.floor(8_500 * DEFAULT_UNISWAPX_QUOTE_ATTEMPT_SHARE) + 50)
    const classicBudget = getRemainingQuoteHandlerBudgetMs(handlerDeadlineAt)
    expect(classicBudget).toBeGreaterThan(uniswapXBudget)
  })

  it('should compute remaining handler budget from shared deadlineAt', () => {
    const handlerDeadlineAt = performance.now() + 5_000
    const remaining = getRemainingQuoteHandlerBudgetMs(handlerDeadlineAt)
    expect(remaining).toBeGreaterThanOrEqual(4_900)
    expect(remaining).toBeLessThanOrEqual(5_000)
  })
})
