/**
 * Archive / fork-state capability probes shared by fork-url selection and Anvil post-boot
 * conformance. Shallow chainId/block/balance probes are not enough: pruned public RPCs
 * (e.g. blockpi) pass those then fail Anvil lazy eth_getCode / eth_getStorageAt / eth_call
 * with `historical state … is not available`.
 *
 * Probe contracts MUST be chain-native: mainnet USDC/DAI have no code on Base, so a Base
 * refresh-pinned scan with mainnet addresses never finds a retained pin (hangs until timeout).
 */

/** @typedef {'mainnet' | 'base'} ForkStateProbeMode */

/** Mainnet USDC — every Swap/LP E2E path eventually eth_calls balanceOf or seeds storage. */
export const FORK_STATE_ERC20_PROBE_ADDRESS = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'

/** DAI — diary failures showed storage lazy-fill against pruned hosts. */
export const FORK_STATE_STORAGE_PROBE_ADDRESS = '0x6B175474E89094C44Da98b954EedeAC495271d0F'

/** Base native USDC (Circle). */
export const FORK_STATE_BASE_ERC20_PROBE_ADDRESS = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913'

/** Base WETH — always present for storage/eth_call archive probes. */
export const FORK_STATE_BASE_STORAGE_PROBE_ADDRESS = '0x4200000000000000000000000000000000000006'

/**
 * @param {ForkStateProbeMode | number | string | undefined} modeOrChainId
 * @returns {{ erc20Address: string, storageAddress: string, mode: ForkStateProbeMode }}
 */
export function resolveForkStateProbeAddresses(modeOrChainId) {
  const raw = modeOrChainId
  const isBase =
    raw === 'base' ||
    raw === 8453 ||
    raw === '8453' ||
    (typeof raw === 'string' && raw.toLowerCase() === '0x2105')
  if (isBase) {
    return {
      mode: 'base',
      erc20Address: FORK_STATE_BASE_ERC20_PROBE_ADDRESS,
      storageAddress: FORK_STATE_BASE_STORAGE_PROBE_ADDRESS,
    }
  }
  return {
    mode: 'mainnet',
    erc20Address: FORK_STATE_ERC20_PROBE_ADDRESS,
    storageAddress: FORK_STATE_STORAGE_PROBE_ADDRESS,
  }
}

/** Slot 0 on ERC-20 (often name/admin packing) — any non-error result proves archive storage. */
export const FORK_STATE_STORAGE_SLOT = '0x0'

/** E2E wallet used for balanceOf — matches Permit2 / Anvil prepare address. */
export const FORK_STATE_BALANCE_OF_OWNER = '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f'

/** `balanceOf(address)` selector + padded owner. */
export function encodeErc20BalanceOfCalldata(ownerAddress) {
  const owner = String(ownerAddress || '')
    .replace(/^0x/i, '')
    .toLowerCase()
    .padStart(64, '0')
  return `0x70a08231${owner}`
}

/**
 * @param {unknown} error
 * @returns {boolean}
 */
export function isHistoricalStateUnavailableError(error) {
  if (!error || typeof error !== 'object') {
    return false
  }
  const message = String(/** @type {{ message?: unknown }} */ (error).message ?? error)
  return /historical state/i.test(message) || /is not available/i.test(message) || /state pruned/i.test(message)
}

/**
 * @param {Response} res
 * @returns {Promise<{ ok: boolean; result?: unknown; error?: unknown; httpStatus: number }>}
 */
async function parseJsonRpc(res) {
  const httpStatus = res.status
  if (!res.ok) {
    return { ok: false, httpStatus }
  }
  let body
  try {
    body = await res.json()
  } catch {
    return { ok: false, httpStatus }
  }
  if (body?.error) {
    return { ok: false, error: body.error, httpStatus }
  }
  return { ok: true, result: body?.result, httpStatus }
}

/**
 * @param {string} rpcUrl
 * @param {{ method: string; params: unknown[]; id?: number }} request
 * @param {AbortSignal} signal
 */
async function jsonRpc(rpcUrl, request, signal) {
  const res = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: request.id ?? 1,
      method: request.method,
      params: request.params,
    }),
    signal,
  })
  return parseJsonRpc(res)
}

/**
 * Probe archive storage + ERC-20 code + eth_call(balanceOf) at a pinned block.
 * Used for both upstream fork-url selection and local Anvil post-prepare conformance.
 *
 * @param {string} rpcUrl
 * @param {{
 *   blockTag: string
 *   signal: AbortSignal
 *   mode?: ForkStateProbeMode | number | string
 *   erc20Address?: string
 *   storageAddress?: string
 *   storageSlot?: string
 *   balanceOfOwner?: string
 * }} options
 * @returns {Promise<{ ok: boolean; reason?: string; details?: Record<string, unknown> }>}
 */
export async function probeForkArchiveStateCapability(rpcUrl, options) {
  const blockTag = options.blockTag
  const signal = options.signal
  const chainProbes = resolveForkStateProbeAddresses(options.mode)
  const erc20Address = options.erc20Address ?? chainProbes.erc20Address
  const storageAddress = options.storageAddress ?? chainProbes.storageAddress
  const storageSlot = options.storageSlot ?? FORK_STATE_STORAGE_SLOT
  const balanceOfOwner = options.balanceOfOwner ?? FORK_STATE_BALANCE_OF_OWNER

  const code = await jsonRpc(
    rpcUrl,
    { method: 'eth_getCode', params: [erc20Address, blockTag], id: 10 },
    signal,
  )
  if (!code.ok) {
    return {
      ok: false,
      reason: isHistoricalStateUnavailableError(code.error)
        ? 'historical_state_unavailable_getCode'
        : 'erc20_getCode_failed',
      details: { error: code.error, httpStatus: code.httpStatus },
    }
  }
  const codeHex = typeof code.result === 'string' ? code.result : ''
  if (!codeHex.startsWith('0x') || codeHex.length <= 2 || codeHex === '0x') {
    return { ok: false, reason: 'erc20_code_empty', details: { code: codeHex } }
  }

  const storage = await jsonRpc(
    rpcUrl,
    { method: 'eth_getStorageAt', params: [storageAddress, storageSlot, blockTag], id: 11 },
    signal,
  )
  if (!storage.ok) {
    return {
      ok: false,
      reason: isHistoricalStateUnavailableError(storage.error)
        ? 'historical_state_unavailable_getStorageAt'
        : 'getStorageAt_failed',
      details: { error: storage.error, httpStatus: storage.httpStatus },
    }
  }
  if (typeof storage.result !== 'string' || !storage.result.startsWith('0x')) {
    return { ok: false, reason: 'getStorageAt_invalid_result', details: { result: storage.result } }
  }

  const call = await jsonRpc(
    rpcUrl,
    {
      method: 'eth_call',
      params: [
        { to: erc20Address, data: encodeErc20BalanceOfCalldata(balanceOfOwner) },
        blockTag,
      ],
      id: 12,
    },
    signal,
  )
  if (!call.ok) {
    return {
      ok: false,
      reason: isHistoricalStateUnavailableError(call.error)
        ? 'historical_state_unavailable_eth_call'
        : 'eth_call_balanceOf_failed',
      details: { error: call.error, httpStatus: call.httpStatus },
    }
  }
  const callHex = typeof call.result === 'string' ? call.result : ''
  if (!callHex.startsWith('0x') || callHex.length < 3) {
    return { ok: false, reason: 'eth_call_balanceOf_invalid_result', details: { result: call.result } }
  }

  return {
    ok: true,
    details: {
      erc20Address,
      storageAddress,
      codeBytes: Math.max(0, (codeHex.length - 2) / 2),
      balanceOfResult: callHex,
    },
  }
}

/**
 * Fast mid-run readiness check for Anvil /ready — only uses state Anvil already has locally
 * after boot conformance (eth_blockNumber + USDC eth_getCode). Avoids eth_getStorageAt /
 * eth_call which re-hit upstream and can 403/hang (publicnode archive token).
 *
 * @param {string} anvilRpcUrl
 * @param {{ timeoutMs?: number, mode?: ForkStateProbeMode | number | string }} [options]
 */
export async function probeAnvilReadyFast(anvilRpcUrl, options = {}) {
  const timeoutMs = options.timeoutMs ?? 2_000
  const { erc20Address } = resolveForkStateProbeAddresses(options.mode)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const block = await jsonRpc(
      anvilRpcUrl,
      { method: 'eth_blockNumber', params: [], id: 1 },
      controller.signal,
    )
    if (!block.ok || typeof block.result !== 'string') {
      return { ok: false, reason: 'eth_blockNumber_failed', details: { error: block.error } }
    }
    const code = await jsonRpc(
      anvilRpcUrl,
      { method: 'eth_getCode', params: [erc20Address, 'latest'], id: 2 },
      controller.signal,
    )
    if (!code.ok) {
      return {
        ok: false,
        reason: isHistoricalStateUnavailableError(code.error)
          ? 'historical_state_unavailable_getCode'
          : 'erc20_getCode_failed',
        details: { error: code.error },
      }
    }
    const codeHex = typeof code.result === 'string' ? code.result : ''
    if (!codeHex.startsWith('0x') || codeHex.length <= 2) {
      return { ok: false, reason: 'erc20_code_empty', details: { code: codeHex } }
    }
    return { ok: true, details: { block: block.result, codeBytes: (codeHex.length - 2) / 2 } }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return {
      ok: false,
      reason: /abort|timeout/i.test(message) ? 'ready_fast_timeout' : 'ready_fast_unreachable',
      details: { message },
    }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Local Anvil post-prepare conformance (uses `latest` — fork tip after prepare/mine).
 * Cold Anvil may take tens of seconds to lazy-fill ERC-20 code/storage from upstream.
 *
 * @param {string} anvilRpcUrl
 * @param {{ timeoutMs?: number; attempts?: number; retryDelayMs?: number; mode?: ForkStateProbeMode | number | string }} [options]
 * @returns {Promise<{ ok: boolean; reason?: string; details?: Record<string, unknown> }>}
 */
export async function probeAnvilForkStateConformance(anvilRpcUrl, options = {}) {
  const timeoutMs = options.timeoutMs ?? 60_000
  const attempts = options.attempts ?? 3
  const retryDelayMs = options.retryDelayMs ?? 2_000
  /** @type {{ ok: boolean; reason?: string; details?: Record<string, unknown> }} */
  let last = { ok: false, reason: 'conformance_unreachable' }

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      last = await probeForkArchiveStateCapability(anvilRpcUrl, {
        blockTag: 'latest',
        signal: controller.signal,
        mode: options.mode,
      })
      if (last.ok) {
        return last
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      last = {
        ok: false,
        reason: /abort|timeout/i.test(message) ? 'conformance_timeout' : 'conformance_unreachable',
        details: { message, attempt },
      }
    } finally {
      clearTimeout(timer)
    }
    if (attempt < attempts) {
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs))
    }
  }
  return last
}
