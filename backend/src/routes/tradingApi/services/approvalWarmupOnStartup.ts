/**
 * Warm Permit2 check_approval for Playwright/Cypress wallet + DAI on local Anvil.
 * Runs after AlphaRouter warmup so the first form-step check_approval does not cold-start behind quote RPC.
 *
 * Primes the full handler (allowance reads + approval calldata + gas), not only raw eth_calls —
 * matches the browser POST /v1/check_approval closed loop.
 */
import { getLogger } from '../../../utils/logger.js'
import { checkApprovalService } from './approvalService.js'

/** Cypress / Playwright Hardhat wallet #0 */
const E2E_WALLET_ADDRESS = '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f'
const E2E_DAI_ADDRESS = '0x6B175474E89094C44Da98b954EedeAC495271d0F'
const E2E_MAINNET_CHAIN_ID = 1
/** 0.01 DAI — common Permit2 E2E form amount. */
const E2E_DAI_AMOUNT_RAW = '10000000000000000'

export async function warmupE2eApprovalOnChainReads(): Promise<void> {
  if (process.env.PLAYWRIGHT_E2E !== '1' && process.env.IS_E2E_TEST !== 'true') {
    return
  }

  const startMs = Date.now()

  try {
    const response = await checkApprovalService({
      walletAddress: E2E_WALLET_ADDRESS,
      token: E2E_DAI_ADDRESS,
      amount: E2E_DAI_AMOUNT_RAW,
      chainId: E2E_MAINNET_CHAIN_ID,
      includeGasInfo: true,
    })
    getLogger().info('tradingApiWarmup: E2E check_approval warmed', {
      chainId: E2E_MAINNET_CHAIN_ID,
      token: E2E_DAI_ADDRESS,
      walletAddress: E2E_WALLET_ADDRESS,
      needsApproval: response.approval != null,
      needsCancel: response.cancel != null,
      durationMs: Date.now() - startMs,
    })
  } catch (error) {
    getLogger().warn('tradingApiWarmup: E2E check_approval warmup failed (non-critical)', {
      error: error instanceof Error ? error.message : String(error),
      durationMs: Date.now() - startMs,
    })
  }
}
