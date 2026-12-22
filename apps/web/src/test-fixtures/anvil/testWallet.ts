export { resolveAnvilMainnetRpcHttpUrl, DEFAULT_ANVIL_MAINNET_RPC_HTTP } from 'test-fixtures/anvil/anvilRpcUrl'

import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { toHex } from 'viem'
import { assume0xAddress } from 'utils/wagmi'
import {
  ANVIL_E2E_PERMIT2_TOKENS,
  depositWethOnAnvil,
  setPermit2AllowanceOnAnvil,
} from 'test-fixtures/anvil/permit2Anvil'
import { warmAnvilForkForSwapE2e } from 'test-fixtures/anvil/forkWarmup'
import { seedLocalMainnetBytecodeOnAnvil } from 'test-fixtures/anvil/seedLocalMainnetBytecode'
import { PLAYWRIGHT_ANVIL_TEST_WALLET } from 'test-fixtures/anvil/anvilTestWalletAddress'
import {
  buildEip7702DesignatorCode,
  isAnvilEip7702DelegationEnabled,
  parseEip7702DelegateFromCode,
  resolveUniswapDelegationImplAddress,
} from 'test-fixtures/anvil/eip7702AnvilDelegation'

export { PLAYWRIGHT_ANVIL_TEST_WALLET }
export {
  buildEip7702DesignatorCode,
  isAnvilEip7702DelegationEnabled,
  parseEip7702DelegateFromCode,
  resolveUniswapDelegationImplAddress,
} from 'test-fixtures/anvil/eip7702AnvilDelegation'

/** 清掉测试 EOA 上的 7702 designator，避免复用已手动 fork 的 Anvil 时仍带 delegation。 */
export async function clearAnvilEip7702Delegation(
  rpcHttpUrl: string,
  addresses?: string[],
): Promise<void> {
  const targets = addresses?.length ? addresses : parseFundAddressesFromEnv()
  for (const address of targets) {
    await anvilRpc(rpcHttpUrl, 'anvil_setCode', [address, '0x'])
  }
}

/** E2E / manual tests: always write EIP-7702 designator (ignores ANVIL_ENABLE_EIP7702_DELEGATION=false). */
export async function forceSetAnvilEip7702Delegation(
  rpcHttpUrl: string,
  addresses?: string[],
  implementationAddress?: string,
): Promise<void> {
  const targets = addresses?.length ? addresses : parseFundAddressesFromEnv()
  const code = buildEip7702DesignatorCode(implementationAddress)
  for (const address of targets) {
    await anvilRpc(rpcHttpUrl, 'anvil_setCode', [address, code])
  }
}

export async function prepareAnvilEip7702Delegation(
  rpcHttpUrl: string,
  addresses?: string[],
): Promise<void> {
  const targets = addresses?.length ? addresses : parseFundAddressesFromEnv()
  if (!isAnvilEip7702DelegationEnabled()) {
    await clearAnvilEip7702Delegation(rpcHttpUrl, targets)
    return
  }
  const code = buildEip7702DesignatorCode()
  for (const address of targets) {
    await anvilRpc(rpcHttpUrl, 'anvil_setCode', [address, code])
  }
}

/** True when test EOA already has a 7702 designator pointing at Uniswap delegation impl. */
export async function isAnvilTestWalletEip7702Delegated(rpcHttpUrl: string): Promise<boolean> {
  const res = await fetch(rpcHttpUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'eth_getCode',
      params: [PLAYWRIGHT_ANVIL_TEST_WALLET, 'latest'],
    }),
    signal: rpcFetchAbortSignal(15_000),
  })
  const json = (await res.json()) as { result?: string; error?: { message?: string } }
  if (json.error) {
    return false
  }
  const delegate = parseEip7702DelegateFromCode(json.result ?? '0x')
  if (!delegate) {
    return false
  }
  return delegate.toLowerCase() === resolveUniswapDelegationImplAddress().toLowerCase()
}

/** Jest jsdom may lack `AbortSignal.timeout` (Node 18+ API). */
function rpcFetchAbortSignal(timeoutMs: number): AbortSignal {
  if (typeof AbortSignal.timeout === 'function') {
    return AbortSignal.timeout(timeoutMs)
  }
  const controller = new AbortController()
  setTimeout(() => controller.abort(), timeoutMs)
  return controller.signal
}

const DEFAULT_FUND_ETH = '10000'
/** Native ETH after Permit2 WETH deposit + `anvil_setBalance` restore (prepare contract). */
export const ANVIL_POST_PREPARE_NATIVE_ETH = '9998'
const POST_PERMIT2_NATIVE_ETH = ANVIL_POST_PREPARE_NATIVE_ETH
/** Soft band around post-prepare baseline (TokenNonTx still shows 9,998.00 within this). */
const POST_PREPARE_NATIVE_MIN_ETH = '9997.9'
const POST_PREPARE_NATIVE_MAX_ETH = '9998.1'

/** Post-prepare `evm_snapshot` id per Anvil HTTP endpoint (local revert; no upstream RPC). */
const prepareSnapshotByRpcUrl = new Map<string, string>()

type PrepareSnapshotCacheRecord = {
  snapshotId: string
  rpcHttpUrl: string
}

function resolvePrepareSnapshotCachePath(rpcHttpUrl: string): string {
  const explicitDir =
    process.env.ANVIL_PREPARE_SNAPSHOT_DIR?.trim() ||
    process.env.REACT_APP_ANVIL_PREPARE_SNAPSHOT_DIR?.trim() ||
    ''
  const cacheDir = explicitDir || path.join(tmpdir(), 'uniswap-anvil-prepare-snapshot')
  let port = '8545'
  try {
    port = new URL(rpcHttpUrl).port || port
  } catch {
    /* keep default port label */
  }
  return path.join(cacheDir, `snapshot-${port}.json`)
}

function readPrepareSnapshotFromDisk(rpcHttpUrl: string): string | undefined {
  try {
    const raw = readFileSync(resolvePrepareSnapshotCachePath(rpcHttpUrl), 'utf-8')
    const parsed = JSON.parse(raw) as PrepareSnapshotCacheRecord
    if (parsed?.rpcHttpUrl === rpcHttpUrl && typeof parsed.snapshotId === 'string' && parsed.snapshotId) {
      return parsed.snapshotId
    }
  } catch {
    /* cache miss or stale file */
  }
  return undefined
}

function writePrepareSnapshotToDisk(rpcHttpUrl: string, snapshotId: string): void {
  const filePath = resolvePrepareSnapshotCachePath(rpcHttpUrl)
  mkdirSync(path.dirname(filePath), { recursive: true })
  const record: PrepareSnapshotCacheRecord = { rpcHttpUrl, snapshotId }
  writeFileSync(filePath, JSON.stringify(record), 'utf-8')
}

function clearPrepareSnapshotCache(rpcHttpUrl: string): void {
  prepareSnapshotByRpcUrl.delete(rpcHttpUrl)
  try {
    unlinkSync(resolvePrepareSnapshotCachePath(rpcHttpUrl))
  } catch {
    /* already absent */
  }
}

async function resolvePrepareSnapshotId(rpcHttpUrl: string): Promise<string | undefined> {
  const inMemory = prepareSnapshotByRpcUrl.get(rpcHttpUrl)
  if (inMemory) {
    return inMemory
  }
  const fromDisk = readPrepareSnapshotFromDisk(rpcHttpUrl)
  if (fromDisk) {
    prepareSnapshotByRpcUrl.set(rpcHttpUrl, fromDisk)
    return fromDisk
  }
  return undefined
}

/** Test-only: clear in-memory snapshot ids between Jest cases. */
export function resetAnvilPrepareSnapshotForTests(): void {
  prepareSnapshotByRpcUrl.clear()
}

function parseFundAddressesFromEnv(): string[] {
  const raw =
    (typeof process !== 'undefined' ? process.env.ANVIL_EXTRA_FUNDED_ADDRESSES : undefined)?.trim() ||
    (typeof process !== 'undefined' ? process.env.REACT_APP_ANVIL_EXTRA_FUNDED_ADDRESSES : undefined)?.trim() ||
    ''
  const fromEnv = raw
    .split(/[\s,]+/)
    .map((a) => a.trim())
    .filter((a) => /^0x[0-9a-fA-F]{40}$/.test(a))
  return [...new Set([PLAYWRIGHT_ANVIL_TEST_WALLET, ...fromEnv])]
}

/**
 * Revert Anvil to the last committed post-prepare snapshot (local only).
 * Replaces `anvil_reset` which re-hydrates accounts from upstream fork RPC (Infura 429).
 */
async function tryRevertAnvilToPrepareSnapshot(rpcHttpUrl: string): Promise<boolean> {
  const snapshotId = await resolvePrepareSnapshotId(rpcHttpUrl)
  if (!snapshotId) {
    return false
  }
  // `evm_revert` consumes the snapshot id (one-shot). Drop cached id before RPC.
  prepareSnapshotByRpcUrl.delete(rpcHttpUrl)
  try {
    const reverted = await anvilRpcResult<boolean>(rpcHttpUrl, 'evm_revert', [snapshotId])
    if (reverted !== true) {
      clearPrepareSnapshotCache(rpcHttpUrl)
      return false
    }
    try {
      unlinkSync(resolvePrepareSnapshotCachePath(rpcHttpUrl))
    } catch {
      /* snapshot id already consumed */
    }
    return true
  } catch {
    clearPrepareSnapshotCache(rpcHttpUrl)
    return false
  }
}

export async function revertAnvilToPrepareSnapshot(rpcHttpUrl: string): Promise<void> {
  await tryRevertAnvilToPrepareSnapshot(rpcHttpUrl)
}

/** @deprecated Use {@link revertAnvilToPrepareSnapshot} — `anvil_reset` hits upstream fork RPC. */
export async function resetAnvilToPinnedMainnetFork(rpcHttpUrl: string): Promise<void> {
  await revertAnvilToPrepareSnapshot(rpcHttpUrl)
}

async function commitAnvilPrepareSnapshot(
  rpcHttpUrl: string,
  options?: { skipStabilize?: boolean },
): Promise<void> {
  await waitForAnvilRpcReady(rpcHttpUrl, { timeoutMs: 90_000 })
  if (!options?.skipStabilize) {
    await stabilizeAnvilBeforeSnapshot(rpcHttpUrl)
  }
  const { evmMineBlocks } = await import('test-fixtures/anvil/evmMine')
  await evmMineBlocks({
    rpcHttpUrl,
    blocks: 1,
    attempts: 4,
    timeoutMs: 45_000,
    clearStaleForkTxs: false,
    setAutomine: true,
  })
  const snapshotId = await anvilRpcResult<string>(rpcHttpUrl, 'evm_snapshot', [], { timeoutMs: 90_000 })
  if (!snapshotId) {
    throw new Error('evm_snapshot returned empty id after prepareAnvilTestWallets')
  }
  prepareSnapshotByRpcUrl.set(rpcHttpUrl, snapshotId)
  writePrepareSnapshotToDisk(rpcHttpUrl, snapshotId)
}

/**
 * 在 Anvil 上为测试地址注资并 impersonate，使 wagmi `mock` 连接器 `eth_sendTransaction` 与余额读数一致。
 * 供 Playwright Anvil webServer、backend bootstrap、anvil fixture 共用。
 */
export async function prepareAnvilTestWallets(
  rpcHttpUrl: string,
  options?: { amountEth?: string; addresses?: string[] },
): Promise<void> {
  await waitForAnvilRpcReady(rpcHttpUrl)
  await stabilizeAnvilBeforeSnapshot(rpcHttpUrl)

  const amountEth = options?.amountEth?.trim() || DEFAULT_FUND_ETH
  const addresses = options?.addresses?.length ? options.addresses : parseFundAddressesFromEnv()

  let wei: bigint
  try {
    const { parseEther } = await import('viem')
    wei = parseEther(amountEth)
  } catch {
    throw new Error(`prepareAnvilTestWallets: invalid amountEth ${amountEth}`)
  }
  const balanceHex = toHex(wei)

  for (const address of addresses) {
    await anvilRpc(rpcHttpUrl, 'anvil_impersonateAccount', [address])
    await anvilRpc(rpcHttpUrl, 'anvil_setBalance', [address, balanceHex])
  }

  const chainIdHex = normalizeAnvilChainIdHex(
    await anvilRpcResult<string>(rpcHttpUrl, 'eth_chainId', []),
  )
  const isMainnetFork = chainIdHex === '0x1'

  // Permit2 / WETH deposit paths are mainnet-addressed; Base uses chain-native USDC/WETH for
  // archive conformance instead (see probeAnvilForkStateConformance mode=base).
  if (isMainnetFork && !isAnvilPermit2PrepareSkipped()) {
    await prepareAnvilPermit2Allowances(rpcHttpUrl, addresses)
  }

  if (isMainnetFork) {
    await maybeWarmAnvilForkUpstream(rpcHttpUrl)
  }

  // Same post-prepare native invariant on mainnet and base (UI TokenNonTx + reuse-stack gates).
  {
    const { parseEther } = await import('viem')
    const postPrepareWei = parseEther(POST_PERMIT2_NATIVE_ETH)
    const postPrepareHex = toHex(postPrepareWei)
    for (const address of addresses) {
      await anvilRpc(rpcHttpUrl, 'anvil_setBalance', [address, postPrepareHex])
    }
  }

  await prepareAnvilEip7702Delegation(rpcHttpUrl, addresses)
  await commitAnvilPrepareSnapshot(rpcHttpUrl)
}

function normalizeAnvilChainIdHex(chainIdHex: string): string {
  const raw = String(chainIdHex || '')
    .trim()
    .toLowerCase()
  if (!raw.startsWith('0x')) {
    return raw
  }
  const body = raw.slice(2).replace(/^0+/, '') || '0'
  return `0x${body}`
}

function isAnvilPermit2PrepareSkipped(): boolean {
  const raw =
    process.env.ANVIL_PREPARE_SKIP_PERMIT2?.trim() ||
    process.env.REACT_APP_ANVIL_PREPARE_SKIP_PERMIT2?.trim() ||
    ''
  return raw === '1' || raw === 'true'
}

function isAnvilForkWarmupSkipped(): boolean {
  const raw =
    process.env.ANVIL_PREPARE_SKIP_FORK_WARMUP?.trim() ||
    process.env.REACT_APP_ANVIL_PREPARE_SKIP_FORK_WARMUP?.trim() ||
    ''
  return raw === '1' || raw === 'true'
}

async function maybeWarmAnvilForkUpstream(rpcHttpUrl: string): Promise<void> {
  if (isAnvilForkWarmupSkipped()) {
    // Playwright boot skips upstream `eth_call` warmup (Infura noise + ~15s); still seed UR/Permit2 bytecode locally.
    await seedLocalMainnetBytecodeOnAnvil(rpcHttpUrl)
    return
  }

  const maxAttempts = 3
  let lastError: unknown
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await warmAnvilForkForSwapE2e(rpcHttpUrl)
      return
    } catch (error) {
      lastError = error
      if (attempt < maxAttempts) {
        // eslint-disable-next-line no-console -- Anvil boot diagnostics
        console.warn(`[warmAnvilForkForSwapE2e] attempt ${attempt} failed, retrying…`)
      }
    }
  }

  const message = lastError instanceof Error ? lastError.message : String(lastError)
  throw new Error(`warmAnvilForkForSwapE2e failed: ${message}`)
}

function resolveMinFundWei(amountEth: string): Promise<bigint> {
  return import('viem').then(({ parseEther }) => parseEther(amountEth))
}

async function areAnvilTestWalletsFunded(
  rpcHttpUrl: string,
  addresses: string[],
  minWei: bigint,
): Promise<boolean> {
  for (const address of addresses) {
    const wei = await getAnvilNativeBalanceWei(rpcHttpUrl, address)
    if (wei < minWei) {
      return false
    }
  }
  return true
}

function isPlaywrightReuseStackMode(): boolean {
  return (
    process.env.PLAYWRIGHT_REUSE_SERVERS === '1' ||
    process.env.PLAYWRIGHT_SKIP_ANVIL === '1' ||
    process.env.PLAYWRIGHT_SKIP_E2E_STACK_CLEANUP === '1'
  )
}

/**
 * Playwright reuse baseline: wallet must match post-prepare native invariant
 * (`prepareAnvilTestWallets` → 9998 ETH), not merely “≥ 1 ETH”.
 * Drifted balances break production UI TokenNonTx labels and swap funding gates.
 */
async function isPlaywrightTestWalletAtPostPrepareBaseline(rpcHttpUrl: string): Promise<boolean> {
  const { parseEther } = await import('viem')
  const wei = await getAnvilNativeBalanceWei(rpcHttpUrl, PLAYWRIGHT_ANVIL_TEST_WALLET)
  const minWei = parseEther(POST_PREPARE_NATIVE_MIN_ETH)
  const maxWei = parseEther(POST_PREPARE_NATIVE_MAX_ETH)
  return wei >= minWei && wei <= maxWei
}

/**
 * Playwright fixture entry: `run-anvil-fork.mjs` already prepares wallets at webServer boot.
 * When upstream fork RPC flakes (429/TLS), re-preparing must not fail if balances are already funded.
 */
export async function ensureAnvilTestWalletsPrepared(
  rpcHttpUrl: string,
  options?: { amountEth?: string; addresses?: string[] },
): Promise<void> {
  await waitForAnvilRpcReady(rpcHttpUrl)
  const amountEth = options?.amountEth?.trim() || DEFAULT_FUND_ETH
  const addresses = options?.addresses?.length ? options.addresses : parseFundAddressesFromEnv()
  const minWei = await resolveMinFundWei(amountEth)

  // Reuse-stack: Anvil was prepared at `playwright:e2e:stack` boot — Cypress `revertHardhat` parity (revert + re-snapshot).
  if (isPlaywrightReuseStackMode()) {
    await waitForAnvilRpcReady(rpcHttpUrl, { timeoutMs: 90_000 })
    const existingSnapshot = await resolvePrepareSnapshotId(rpcHttpUrl)
    if (existingSnapshot) {
      await stabilizeAnvilBeforeSnapshot(rpcHttpUrl)
      const reverted = await tryRevertAnvilToPrepareSnapshot(rpcHttpUrl)
      if (reverted && (await isPlaywrightTestWalletAtPostPrepareBaseline(rpcHttpUrl))) {
        await commitAnvilPrepareSnapshot(rpcHttpUrl, { skipStabilize: true })
        return
      }
      clearPrepareSnapshotCache(rpcHttpUrl)
    }
    if (await isPlaywrightTestWalletAtPostPrepareBaseline(rpcHttpUrl)) {
      await commitAnvilPrepareSnapshot(rpcHttpUrl)
      return
    }
    // Baseline drifted (spent ETH / failed mid-swap) — re-run full prepare (fund → WETH → 9998 restore).
    await prepareAnvilTestWallets(rpcHttpUrl, options)
    if (!(await isPlaywrightTestWalletAtPostPrepareBaseline(rpcHttpUrl))) {
      throw new Error(
        'ensureAnvilTestWalletsPrepared: reuse-stack Anvil post-prepare baseline missing after re-prepare. ' +
          'Restart: yarn workspace @uniswap/interface playwright:cleanup && playwright:e2e:stack',
      )
    }
    return
  }

  const existingSnapshot = await resolvePrepareSnapshotId(rpcHttpUrl)
  if (existingSnapshot) {
    await stabilizeAnvilBeforeSnapshot(rpcHttpUrl)
    const reverted = await tryRevertAnvilToPrepareSnapshot(rpcHttpUrl)
    if (reverted && (await areAnvilTestWalletsFunded(rpcHttpUrl, addresses, minWei))) {
      // Cypress `revertHardhat`: revert + re-snapshot only — baseline snapshot already includes fork warmup.
      await commitAnvilPrepareSnapshot(rpcHttpUrl, { skipStabilize: true })
      return
    }
    clearPrepareSnapshotCache(rpcHttpUrl)
  }

  // `run-anvil-fork.mjs` prepares in a separate process; snapshot id is on disk but in-memory Map is empty.
  if (await areAnvilTestWalletsFunded(rpcHttpUrl, addresses, minWei)) {
    await commitAnvilPrepareSnapshot(rpcHttpUrl)
    return
  }

  // Fresh fork at pinned block: no upstream reset; fund + snapshot once.
  try {
    await prepareAnvilTestWallets(rpcHttpUrl, options)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    const nonceConflict = /nonce too low/i.test(message)
    if (nonceConflict) {
      await stabilizeAnvilBeforeSnapshot(rpcHttpUrl)
      const snapshotAfterStabilize = await resolvePrepareSnapshotId(rpcHttpUrl)
      if (snapshotAfterStabilize && (await tryRevertAnvilToPrepareSnapshot(rpcHttpUrl))) {
        if (await areAnvilTestWalletsFunded(rpcHttpUrl, addresses, minWei)) {
          await commitAnvilPrepareSnapshot(rpcHttpUrl)
          // eslint-disable-next-line no-console -- Playwright fixture diagnostics
          console.warn(
            `[ensureAnvilTestWalletsPrepared] prepare nonce conflict; reverted to baseline snapshot (${message})`,
          )
          return
        }
      }
    }
    if (await areAnvilTestWalletsFunded(rpcHttpUrl, addresses, minWei)) {
      await commitAnvilPrepareSnapshot(rpcHttpUrl)
      const message = error instanceof Error ? error.message : String(error)
      // eslint-disable-next-line no-console -- Playwright fixture diagnostics when partial prepare succeeded
      console.warn(
        `[ensureAnvilTestWalletsPrepared] prepare failed but wallet balance OK; snapshot committed (${message})`,
      )
      return
    }
    throw error
  }
}

async function getAnvilNativeBalanceWei(rpcHttpUrl: string, address: string): Promise<bigint> {
  const res = await fetch(rpcHttpUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'eth_getBalance',
      params: [address, 'latest'],
    }),
    signal: rpcFetchAbortSignal(15_000),
  })
  const json = (await res.json()) as { result?: string; error?: { message?: string } }
  if (json.error) {
    throw new Error(`eth_getBalance failed for ${address}: ${json.error.message ?? 'unknown'}`)
  }
  const raw = json.result ?? '0x0'
  if (raw === '0x' || raw === '') {
    return 0n
  }
  return BigInt(raw)
}

/**
 * Cypress `hardhat.approval.setPermit2Allowance` 等价：在 fork 上为测试 EOA 写入 Permit2 → UR 额度，
 * 避免 live `eth_estimateGas` / 真实 swap 路径触发 `AllowanceExpired`（0xd81b2f2e）。
 */
export async function prepareAnvilPermit2Allowances(
  rpcHttpUrl: string,
  addresses?: string[],
): Promise<void> {
  const owners = addresses?.length ? addresses : parseFundAddressesFromEnv()
  for (const owner of owners) {
    const ownerAddress = assume0xAddress(owner)
    await depositWethOnAnvil(rpcHttpUrl, ownerAddress, '2')
    for (const token of ANVIL_E2E_PERMIT2_TOKENS) {
      await setPermit2AllowanceOnAnvil(rpcHttpUrl, ownerAddress, token)
    }
  }
}

/**
 * Clear Anvil's pending + ready tx pool after fork boot (Foundry `anvil_dropAllTransactions`).
 * Stale upstream mempool txs otherwise get mined with `ReadyTransactionMiner` and log
 * `Skipping invalid tx execution … nonce too low` when their nonce is behind fork state.
 *
 * @see https://www.getfoundry.sh/anvil/custom-methods/#transaction-pool
 * @see https://github.com/foundry-rs/foundry/pull/7643
 */
export async function clearAnvilForkTransactionPool(rpcHttpUrl: string): Promise<void> {
  await anvilRpc(rpcHttpUrl, 'anvil_dropAllTransactions', [])
}

/**
 * Align Anvil tip timestamp to wall clock (Pinned forks otherwise look “hours/days stale”
 * vs Multicall `getCurrentBlockTimestamp` / Permit2 deadline checks).
 */
async function syncAnvilBlockTimestampToWallClock(rpcHttpUrl: string, bufferSeconds = 30): Promise<void> {
  const blockNumberHex = await anvilRpcResult<string>(rpcHttpUrl, 'eth_blockNumber', [])
  const block = await anvilRpcResult<{ timestamp?: string } | null>(rpcHttpUrl, 'eth_getBlockByNumber', [
    blockNumberHex,
    false,
  ])
  const blockTimestamp = block?.timestamp ? Number.parseInt(block.timestamp, 16) : 0
  if (!Number.isFinite(blockTimestamp) || blockTimestamp <= 0) {
    return
  }
  const targetTimestamp = Math.floor(Date.now() / 1000) + bufferSeconds
  const delta = targetTimestamp - blockTimestamp
  if (delta > 0) {
    await anvilRpc(rpcHttpUrl, 'evm_increaseTime', [delta])
  }
}

/** Re-enable automine and drain pending txs before `evm_snapshot` (shared Anvil after automine=false specs). */
export async function stabilizeAnvilBeforeSnapshot(rpcHttpUrl: string): Promise<void> {
  await waitForAnvilRpcReady(rpcHttpUrl, { timeoutMs: 60_000 })
  await anvilRpc(rpcHttpUrl, 'evm_setAutomine', [true])
  await clearAnvilForkTransactionPool(rpcHttpUrl)
  try {
    await syncAnvilBlockTimestampToWallClock(rpcHttpUrl)
  } catch {
    // Non-fatal: connectivity UI / Permit2 still benefit when sync succeeds on later attempts.
  }
  const { evmMineBlocks } = await import('test-fixtures/anvil/evmMine')
  try {
    await evmMineBlocks({
      rpcHttpUrl,
      blocks: 1,
      attempts: 4,
      timeoutMs: 45_000,
      clearStaleForkTxs: false,
      setAutomine: null,
    })
  } catch {
    // Timestamp skew after automine=false suites — pool drain + automine=true is enough for most cases.
  }
}

/** Poll until Anvil responds to lightweight RPC (shared fork may be busy with backend quote/approval). */
export async function waitForAnvilRpcReady(
  rpcHttpUrl: string,
  options?: { timeoutMs?: number; pollMs?: number },
): Promise<void> {
  const timeoutMs = options?.timeoutMs ?? 60_000
  const pollMs = options?.pollMs ?? 250
  const started = Date.now()
  let lastError: unknown
  for (;;) {
    try {
      await anvilRpcResultOnce<string>(rpcHttpUrl, 'eth_blockNumber', [], { timeoutMs: 5_000 })
      return
    } catch (error) {
      lastError = error
      if (Date.now() - started >= timeoutMs) {
        break
      }
      await new Promise((r) => setTimeout(r, pollMs))
    }
  }
  const message = lastError instanceof Error ? lastError.message : String(lastError)
  throw new Error(`waitForAnvilRpcReady: Anvil not responsive within ${timeoutMs}ms (${message})`)
}

async function anvilRpc(rpcHttpUrl: string, method: string, params: unknown[]): Promise<void> {
  await anvilRpcResult(rpcHttpUrl, method, params)
}

const ANVIL_RPC_MAX_ATTEMPTS = 3

async function anvilRpcResult<T>(
  rpcHttpUrl: string,
  method: string,
  params: unknown[],
  options?: { timeoutMs?: number },
): Promise<T> {
  let lastError: unknown
  for (let attempt = 1; attempt <= ANVIL_RPC_MAX_ATTEMPTS; attempt++) {
    try {
      return await anvilRpcResultOnce<T>(rpcHttpUrl, method, params, options)
    } catch (error) {
      lastError = error
      const timedOut =
        error instanceof Error &&
        (error.name === 'TimeoutError' || /aborted due to timeout/i.test(error.message))
      if (method === 'evm_snapshot' && timedOut && attempt < ANVIL_RPC_MAX_ATTEMPTS) {
        await stabilizeAnvilBeforeSnapshot(rpcHttpUrl)
        continue
      }
      if (timedOut && attempt < ANVIL_RPC_MAX_ATTEMPTS) {
        await waitForAnvilRpcReady(rpcHttpUrl, { timeoutMs: 10_000, pollMs: 200 })
        await new Promise((r) => setTimeout(r, 200 * attempt))
        continue
      }
      throw error
    }
  }
  throw lastError
}

async function anvilRpcResultOnce<T>(
  rpcHttpUrl: string,
  method: string,
  params: unknown[],
  options?: { timeoutMs?: number },
): Promise<T> {
  const timeoutMs = options?.timeoutMs ?? 30_000
  const res = await fetch(rpcHttpUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: rpcFetchAbortSignal(timeoutMs),
  })
  const json = (await res.json()) as { result?: T; error?: { message?: string } }
  if (json.error) {
    throw new Error(`${method} failed: ${json.error.message ?? 'unknown'}`)
  }
  return json.result as T
}
