/**
 * Warm POST /v1/swap create_swap + on-chain simulateTransaction for Playwright E2E wallet.
 *
 * Diary 20260809-131607: first create_swap ~6s (quote encode + Anvil eth_call simulate);
 * subsequent calls ~tens of ms. Approval warmup alone does not exercise createSwapService.
 */
import { NATIVE_ADDRESS_FOR_TRADING_API } from '../../../constants/chainAddresses.js'
import { generateQuote } from '../../../services/quoteService.js'
import type { ClassicQuoteData } from '../../../services/quoteService.types.js'
import type { ClassicQuote } from '../../../types/tradingApi.js'
import { getLogger } from '../../../utils/logger.js'
import { createSwapService } from './swapService.js'

/** Cypress / Playwright Hardhat wallet #0 — same as approvalWarmupOnStartup. */
const E2E_WALLET_ADDRESS = '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f'
const E2E_USDC_MAINNET = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
const E2E_MAINNET_CHAIN_ID = 1
/** 0.01 ETH — common classic swap form amount on fork. */
const E2E_ETH_AMOUNT_RAW = '10000000000000000'

export async function warmupE2eCreateSwapSimulate(): Promise<void> {
  if (process.env.PLAYWRIGHT_E2E !== '1' && process.env.IS_E2E_TEST !== 'true') {
    return
  }

  const startMs = Date.now()

  try {
    // Classic config: production POST /v1/quote maps swapper → configs[].recipient (ClassicAPIConfig).
    const ura = await generateQuote({
      tokenIn: NATIVE_ADDRESS_FOR_TRADING_API,
      tokenInChainId: E2E_MAINNET_CHAIN_ID,
      tokenOut: E2E_USDC_MAINNET,
      tokenOutChainId: E2E_MAINNET_CHAIN_ID,
      amount: E2E_ETH_AMOUNT_RAW,
      type: 'EXACT_INPUT',
      configs: [
        {
          routingType: 'CLASSIC',
          recipient: E2E_WALLET_ADDRESS,
          simulateFromAddress: E2E_WALLET_ADDRESS,
        },
      ],
    })

    if (ura.routing !== 'CLASSIC' || !ura.quote) {
      getLogger().warn('tradingApiWarmup: E2E create_swap skipped (non-classic quote)', {
        routing: ura.routing,
        durationMs: Date.now() - startMs,
      })
      return
    }

    const classic = ura.quote as ClassicQuoteData & ClassicQuote & { swapper?: string }
    const quoteForSwap: ClassicQuote = {
      ...classic,
      swapper: classic.swapper ?? E2E_WALLET_ADDRESS,
    }

    const response = await createSwapService({
      quote: quoteForSwap,
      simulateTransaction: true,
    })

    getLogger().info('tradingApiWarmup: E2E create_swap+simulate warmed', {
      chainId: E2E_MAINNET_CHAIN_ID,
      walletAddress: E2E_WALLET_ADDRESS,
      hasSwap: response.swap != null,
      durationMs: Date.now() - startMs,
    })
  } catch (error) {
    getLogger().warn('tradingApiWarmup: E2E create_swap+simulate warmup failed (non-critical)', {
      error: error instanceof Error ? error.message : String(error),
      durationMs: Date.now() - startMs,
    })
  }
}
