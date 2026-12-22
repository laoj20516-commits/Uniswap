import { expect, type Page } from '@playwright/test'
import { anvilRpcClient } from 'playwright/anvil/utils'
import type { ExtendedAnvilClient } from 'playwright/fixtures/anvil'
import { TEST_WALLET_ADDRESS } from 'playwright/fixtures/anvil'
import { POSITION_E2E_LOADING_GATE_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import {
  installSwapWalletRpcMonitor,
  type SwapWalletRpcMonitor,
} from 'playwright/fixtures/walletRpcMonitor'
import { setAnvilAutomine } from 'playwright/utils/anvilAutomine'
import { mineAnvilResilient } from 'playwright/utils/anvilMineResilient'
import {
  formatAnvilSwapTxInspection,
  inspectLatestAnvilSwapTxReceipts,
} from 'playwright/utils/e2eAnvilSwapTxReceipt'
import { domClick } from 'playwright/utils/domClick'
import { recordE2eIssueViaPlaywright } from 'playwright/utils/playwrightE2eIssue'
import { readLiquidityFormForensicsFromPage } from 'playwright/utils/liquidityFormForensics'
import {
  LiquidityE2eIssueCode,
  buildLiquidityConfirmTimeoutE2eContext,
} from 'utilities/src/e2e/liquidityForensics'
import { resolveAnvilMainnetRpcHttpUrl } from 'test-fixtures/anvil/anvilRpcUrl'
import { getAddress, type Address } from 'viem'

/** Mainnet Uniswap V4 PositionManager (same as `lpServiceConfig`). */
const V4_POSITION_MANAGER_MAINNET = getAddress('0xbD216513d74C8cf14cf4747E6AaA6420FF64ee9e')

const ERC721_POSITION_ABI = [
  {
    type: 'function',
    name: 'balanceOf',
    stateMutability: 'view',
    inputs: [{ name: 'owner', type: 'address' }],
    outputs: [{ type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'ownerOf',
    stateMutability: 'view',
    inputs: [{ name: 'tokenId', type: 'uint256' }],
    outputs: [{ type: 'address' }],
  },
  {
    type: 'function',
    name: 'nextTokenId',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'uint256' }],
  },
] as const

async function readV4PositionNftBalance(owner: Address): Promise<bigint> {
  return anvilRpcClient.readContract({
    address: V4_POSITION_MANAGER_MAINNET,
    abi: ERC721_POSITION_ABI,
    functionName: 'balanceOf',
    args: [owner],
  })
}

/**
 * V4 PositionManager is ERC721 but not Enumerable — use `nextTokenId` + `ownerOf` walk.
 * Fresh mints assign `tokenId = nextTokenId++`, so the owner's latest id is near the tip.
 */
export async function readLatestOwnedV4TokenId(
  _anvil: ExtendedAnvilClient,
  owner: Address = TEST_WALLET_ADDRESS,
  options?: { maxScan?: number },
): Promise<string> {
  const balance = await readV4PositionNftBalance(owner)
  if (balance === 0n) {
    throw new Error(`No V4 position NFTs owned by ${owner} on Anvil — create failed or never mined`)
  }
  const nextTokenId = await anvilRpcClient.readContract({
    address: V4_POSITION_MANAGER_MAINNET,
    abi: ERC721_POSITION_ABI,
    functionName: 'nextTokenId',
  })
  const maxScan = BigInt(options?.maxScan ?? 256)
  const ownerLower = owner.toLowerCase()
  let found: bigint | null = null
  for (let offset = 1n; offset <= maxScan && nextTokenId > offset; offset++) {
    const tokenId = nextTokenId - offset
    try {
      const tokenOwner = await anvilRpcClient.readContract({
        address: V4_POSITION_MANAGER_MAINNET,
        abi: ERC721_POSITION_ABI,
        functionName: 'ownerOf',
        args: [tokenId],
      })
      if (tokenOwner.toLowerCase() === ownerLower) {
        found = tokenId
        break
      }
    } catch {
      // Token may not exist / burned — keep scanning.
    }
  }
  if (found == null) {
    throw new Error(
      `Owned ${balance} V4 NFT(s) but could not resolve tokenId for ${owner} within last ${maxScan} mints (nextTokenId=${nextTokenId})`,
    )
  }
  return found.toString()
}

/** Wait until `owner` owns at least `minCount` V4 NFTs (post-create inclusion). */
export async function waitForOwnedV4TokenCount(
  _anvil: ExtendedAnvilClient,
  options?: { owner?: Address; minCount?: number; timeoutMs?: number },
): Promise<bigint> {
  const owner = options?.owner ?? TEST_WALLET_ADDRESS
  const minCount = BigInt(options?.minCount ?? 1)
  const timeoutMs = options?.timeoutMs ?? POSITION_E2E_LOADING_GATE_TIMEOUT_MS
  // Inclusion is automine-driven; do not remine while watching NFT balance.
  await expect
    .poll(async () => readV4PositionNftBalance(owner), { timeout: timeoutMs })
    .toBeGreaterThanOrEqual(minCount)
  return readV4PositionNftBalance(owner)
}

async function walletHasPendingAnvilTxs(
  anvil: ExtendedAnvilClient,
  walletAddress: Address,
): Promise<boolean> {
  const ownerAddress = getAddress(walletAddress)
  const ownerLower = ownerAddress.toLowerCase()
  const pool = await anvil.getTxpoolContent()
  const pending =
    pool.pending[ownerAddress] ??
    Object.entries(pool.pending).find(([addr]) => addr.toLowerCase() === ownerLower)?.[1]
  const queued =
    pool.queued[ownerAddress] ??
    Object.entries(pool.queued).find(([addr]) => addr.toLowerCase() === ownerLower)?.[1]
  return (
    (pending !== undefined && Object.keys(pending).length > 0) ||
    (queued !== undefined && Object.keys(queued).length > 0)
  )
}

/**
 * Wait for Anvil automine to include wallet txs — never race with `evm_mine` while automine is on
 * (same contract as swap E2E `awaitAnvilWalletTxInclusion`).
 * If hashes exist but receipts never appear (stalled pool / automine gap), recover once with
 * automine + resilient mine — never empty-mine between healthy multi-tx steps.
 */
async function awaitAnvilLiquidityTxInclusion(
  anvil: ExtendedAnvilClient,
  walletRpcMonitor: SwapWalletRpcMonitor,
  timeoutMs: number,
): Promise<void> {
  const rpcHttpUrl = resolveAnvilMainnetRpcHttpUrl()
  const started = Date.now()
  let recoveredStalledInclusion = false
  while (Date.now() - started < timeoutMs) {
    await walletRpcMonitor.refreshFromPage()
    const pending = await walletHasPendingAnvilTxs(anvil, TEST_WALLET_ADDRESS)
    const hashes = walletRpcMonitor.sentTransactionHashes
    if (hashes.length > 0) {
      const inspections = await inspectLatestAnvilSwapTxReceipts(rpcHttpUrl, hashes)
      const reverted = inspections.find((inspection) => inspection.status === 'reverted')
      if (reverted) {
        throw new Error(`Liquidity on-chain tx reverted: ${formatAnvilSwapTxInspection(reverted)}`)
      }
      const allTerminal =
        inspections.length >= hashes.length &&
        inspections.every((entry) => entry.status === 'success' || entry.status === 'reverted')
      if (allTerminal && !pending) {
        // Automine only — never empty-mine after inclusion (can stall Permit2 → mint nonce / estimateGas).
        return
      }
      // Hashes observed but no receipt yet under automine — one recovery mine (proxy_empty / stalled tip).
      const elapsed = Date.now() - started
      if (!recoveredStalledInclusion && elapsed > Math.min(8_000, Math.floor(timeoutMs / 3))) {
        recoveredStalledInclusion = true
        await setAnvilAutomine(true)
        await mineAnvilResilient(anvil, { clearStaleForkTxs: false })
      }
    } else if (!pending) {
      return
    }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
}

async function liquidityPipelineFinalizedOnPage(page: Page): Promise<boolean> {
  const diagnostics = await page.evaluate(() => window.__liquidityE2eDiagnostics ?? [])
  return diagnostics.some(
    (event) =>
      event.source === 'wait.receipt.finalize_dispatched' ||
      event.source === 'wait.receipt.completed',
  )
}

/**
 * After Create/Confirm, `liquiditySaga` prompts the wallet for approve → LP (no second UI CTA).
 * Production sealing: automine only — same contract as swap `confirmSwapReview`.
 * Never remine while waiting on Confirmed titles (Permit2 → mint is multi-tx).
 * Success = Confirmed activity title (NFT mint alone is not sufficient for the UI contract).
 */
export async function confirmLiquidityReview(
  page: Page,
  anvil: ExtendedAnvilClient,
  options: {
    submitButton: ReturnType<Page['getByRole']>
    successTitle: string | RegExp
    walletRpcMonitor?: SwapWalletRpcMonitor
    timeoutMs?: number
  },
): Promise<SwapWalletRpcMonitor> {
  const timeoutMs = options.timeoutMs ?? POSITION_E2E_LOADING_GATE_TIMEOUT_MS
  const walletRpcMonitor = options.walletRpcMonitor ?? await installSwapWalletRpcMonitor(page)
  const rpcHttpUrl = resolveAnvilMainnetRpcHttpUrl()
  const nftBefore = await readV4PositionNftBalance(TEST_WALLET_ADDRESS)

  await setAnvilAutomine(true)
  await expect(options.submitButton).toBeVisible({ timeout: timeoutMs })
  await expect(options.submitButton).toBeEnabled({ timeout: timeoutMs })
  await domClick(options.submitButton)

  try {
    await walletRpcMonitor.waitForWalletActivity(anvil, TEST_WALLET_ADDRESS, timeoutMs)
  } catch {
    // ProgressIndicator may already show; still wait on success title / inclusion below.
  }

  try {
    await awaitAnvilLiquidityTxInclusion(anvil, walletRpcMonitor, timeoutMs)
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Liquidity on-chain tx reverted')) {
      throw error
    }
  }

  // Success is the Confirmed activity title; LP flows are multi-tx (Permit2 → mint/increase).
  // Seal follow-up sends with automine only — never remine empty blocks between steps.
  try {
    await expect
      .poll(
        async () => {
          // Prefer UI success first — follow-up pending RPC waits must not starve the Confirmed title.
          if (await page.getByText(options.successTitle).first().isVisible().catch(() => false)) {
            return true
          }
          // Saga may finalize on-chain while ActivityPopup already auto-dismissed (DEFAULT_TXN_DISMISS_MS).
          if (await liquidityPipelineFinalizedOnPage(page)) {
            return true
          }
          await walletRpcMonitor.refreshFromPage()
          const remaining = Math.max(5_000, timeoutMs)
          if (await walletHasPendingAnvilTxs(anvil, TEST_WALLET_ADDRESS)) {
            await awaitAnvilLiquidityTxInclusion(anvil, walletRpcMonitor, Math.min(15_000, remaining))
          }
          const hashes = walletRpcMonitor.sentTransactionHashes
          if (hashes.length > 0) {
            const inspections = await inspectLatestAnvilSwapTxReceipts(rpcHttpUrl, hashes)
            const reverted = inspections.find((inspection) => inspection.status === 'reverted')
            if (reverted) {
              throw new Error(`Liquidity on-chain tx reverted: ${formatAnvilSwapTxInspection(reverted)}`)
            }
          }
          return page.getByText(options.successTitle).first().isVisible().catch(() => false)
        },
        { timeout: timeoutMs },
      )
      .toBe(true)
  } catch (error) {
    const nftNow = await readV4PositionNftBalance(TEST_WALLET_ADDRESS)
    const hashes = walletRpcMonitor.sentTransactionHashes
    const inspections =
      hashes.length > 0 ? await inspectLatestAnvilSwapTxReceipts(rpcHttpUrl, hashes) : []
    const pendingLabels = await page
      .getByText(/Confirm in wallet|Create position failed|Increase failed|failed/i)
      .allTextContents()
      .catch(() => [])
    const liquidityForensics = await readLiquidityFormForensicsFromPage(page).catch(() => null)
    const successTitleVisible = await page
      .getByText(options.successTitle)
      .first()
      .isVisible()
      .catch(() => false)
    await recordE2eIssueViaPlaywright(page, {
      severity: 'error',
      code: LiquidityE2eIssueCode.ConfirmTimeout,
      message: `confirmLiquidityReview timed out waiting for ${String(options.successTitle)}`,
      context: buildLiquidityConfirmTimeoutE2eContext({
        successTitle: String(options.successTitle),
        nftBefore,
        nftNow,
        sentHashes: hashes,
        walletMethods: walletRpcMonitor.methods,
        successTitleVisible,
        pagePath: page.url(),
        ...(liquidityForensics?.lastDiagnosticSource
          ? { lastDiagnosticsSource: liquidityForensics.lastDiagnosticSource }
          : {}),
        ...(liquidityForensics?.lastDiagnosticDetail
          ? { lastDiagnosticsDetail: liquidityForensics.lastDiagnosticDetail }
          : {}),
        ...(liquidityForensics?.waitSummary ? { waitSummary: liquidityForensics.waitSummary } : {}),
        ...(liquidityForensics?.restSummary ? { restSummary: liquidityForensics.restSummary } : {}),
        ...(liquidityForensics?.graphqlSummary
          ? { graphqlSummary: liquidityForensics.graphqlSummary }
          : {}),
      }),
    }).catch(() => undefined)
    const waitSummary = liquidityForensics?.waitSummary as
      | {
          startedIncomplete?: string[]
          initiatedIncomplete?: string[]
          waitSkipped?: Array<{ stepType?: string }>
          finalizeDispatched?: string[]
        }
      | undefined
    const waitIncomplete = (waitSummary?.startedIncomplete ?? []).join(',')
    const initiatedIncomplete = (waitSummary?.initiatedIncomplete ?? []).join(',')
    const waitSkipped = (waitSummary?.waitSkipped ?? [])
      .map((entry) => entry.stepType)
      .filter(Boolean)
      .join(',')
    const finalizeDispatched = (waitSummary?.finalizeDispatched ?? []).join(',')
    throw new Error(
      [
        `confirmLiquidityReview timed out waiting for ${String(options.successTitle)}`,
        `nftBefore=${nftBefore} nftNow=${nftNow} nftMinted=${nftNow > nftBefore}`,
        `successTitleVisible=${successTitleVisible}`,
        `pagePath=${page.url()}`,
        `walletMethods=${walletRpcMonitor.methods.join(',') || '(none)'}`,
        `sentHashes=${hashes.join(',') || '(none)'}`,
        `inspections=${inspections.map(formatAnvilSwapTxInspection).join(' | ') || '(none)'}`,
        `pendingLabels=${pendingLabels.slice(0, 5).join(' | ') || '(none)'}`,
        `successTitles=${liquidityForensics?.visibleSuccessTitles?.slice(0, 5).join(' | ') || '(none)'}`,
        `waitIncomplete=${waitIncomplete || '(none)'}`,
        `initiatedIncomplete=${initiatedIncomplete || '(none)'}`,
        `waitSkipped=${waitSkipped || '(none)'}`,
        `finalizeDispatched=${finalizeDispatched || '(none)'}`,
        `lastDiagnostic=${liquidityForensics?.lastDiagnosticSource ?? '(none)'}`,
        `diagnosticsCount=${liquidityForensics?.diagnosticsCount ?? 0}`,
        error instanceof Error ? error.message : String(error),
      ].join('\n'),
    )
  }

  return walletRpcMonitor
}
