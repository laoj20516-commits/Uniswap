/**
 * Throttled OnChainQuoteProvider for Playwright / Cypress Anvil fork.
 * Default SOR batch (multicallChunk 210 × gasLimitPerCall 705k) saturates single-process Anvil and
 * stalls approval reads (check_approval local-cached timeouts + eth_call OutOfGas).
 */
import { ChainId } from '@uniswap/sdk-core'
import type { BaseProvider } from '@ethersproject/providers'
import { OnChainQuoteProvider, UniswapMulticallProvider } from '@uniswap/smart-order-router'
import {
  DEFAULT_BATCH_PARAMS,
  DEFAULT_BLOCK_NUMBER_CONFIGS,
  DEFAULT_GAS_ERROR_FAILURE_OVERRIDES,
  DEFAULT_RETRY_OPTIONS,
  DEFAULT_SUCCESS_RATE_FAILURE_OVERRIDES,
} from '@uniswap/smart-order-router/build/main/util/onchainQuoteProviderConfigs.js'

/** Throttled vs packages/smart-order-router DEFAULT_BATCH_PARAMS (210 × 705k). */
const ANVIL_E2E_BATCH_PARAMS = {
  multicallChunk: 12,
  gasLimitPerCall: 3_000_000,
  quoteMinSuccessRate: DEFAULT_BATCH_PARAMS.quoteMinSuccessRate,
}

const ANVIL_E2E_GAS_ERROR_OVERRIDES = {
  gasLimitOverride: Math.max(DEFAULT_GAS_ERROR_FAILURE_OVERRIDES.gasLimitOverride ?? 0, 5_000_000),
  multicallChunk: Math.min(DEFAULT_GAS_ERROR_FAILURE_OVERRIDES.multicallChunk ?? 70, 8),
}

const ANVIL_E2E_SUCCESS_RATE_OVERRIDES = {
  gasLimitOverride: Math.max(DEFAULT_SUCCESS_RATE_FAILURE_OVERRIDES.gasLimitOverride ?? 0, 4_000_000),
  multicallChunk: Math.min(DEFAULT_SUCCESS_RATE_FAILURE_OVERRIDES.multicallChunk ?? 110, 10),
}

/** Mirrors AlphaRouter mainnet OnChainQuoteProvider wiring (see alpha-router.ts ChainId.MAINNET). */
const ANVIL_E2E_QUOTE_RETRY_OPTIONS = {
  ...DEFAULT_RETRY_OPTIONS,
  retries: 1,
  maxTimeout: 500,
}

export function createAnvilE2eOnChainQuoteProvider(
  chainId: ChainId,
  provider: BaseProvider,
): OnChainQuoteProvider {
  const multicall2Provider = new UniswapMulticallProvider(chainId, provider, 500_000)
  return new OnChainQuoteProvider(
    chainId,
    provider,
    multicall2Provider,
    ANVIL_E2E_QUOTE_RETRY_OPTIONS,
    () => ANVIL_E2E_BATCH_PARAMS,
    () => ANVIL_E2E_GAS_ERROR_OVERRIDES,
    () => ANVIL_E2E_SUCCESS_RATE_OVERRIDES,
    () => DEFAULT_BLOCK_NUMBER_CONFIGS,
  )
}
