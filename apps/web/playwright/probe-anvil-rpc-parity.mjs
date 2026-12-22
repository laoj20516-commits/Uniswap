/**
 * Verify backend / frontend RPC proxy serves the same fork as local Anvil (Playwright wallet harness).
 * When blocks diverge, browser balance reads return 0 and Anvil swap specs fail without a visible UI error.
 * Also probes fork-state conformance (code/storage/eth_call) so pruned Anvil upstreams fail preflight.
 */

import { ensurePlaywrightLoopbackBypassesProxy } from './e2e-local-proxy-bypass.mjs'
import { probeAnvilForkStateConformance } from '../scripts/forkArchiveStateProbe.mjs'

const DEFAULT_ANVIL_RPC = 'http://127.0.0.1:8545'
const DEFAULT_BACKEND = 'http://127.0.0.1:4000'
const DEFAULT_FRONTEND = 'http://127.0.0.1:3000'

const PROXY_ENV_KEYS = [
  'HTTP_PROXY',
  'HTTPS_PROXY',
  'ALL_PROXY',
  'http_proxy',
  'https_proxy',
  'all_proxy',
]

/**
 * Clash / system HTTP_PROXY can still intercept undici `fetch` to 127.0.0.1 even with NO_PROXY.
 * Preflight only talks to loopback — clear proxy env for the duration of RPC probes.
 * @returns {() => void} restore
 */
function suspendProxyEnvForLoopbackProbes() {
  /** @type {Record<string, string | undefined>} */
  const saved = {}
  for (const key of PROXY_ENV_KEYS) {
    saved[key] = process.env[key]
    delete process.env[key]
  }
  return () => {
    for (const key of PROXY_ENV_KEYS) {
      if (saved[key] === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = saved[key]
      }
    }
  }
}

/**
 * @param {number} ms
 */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * @param {string} rpcUrl
 * @param {number} timeoutMs
 * @param {{ attempts?: number }} [options]
 */
async function fetchEthBlockNumber(rpcUrl, timeoutMs, options = {}) {
  const attempts = options.attempts ?? 3
  /** @type {unknown} */
  let lastErr
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const res = await fetch(rpcUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_blockNumber', params: [] }),
        signal: AbortSignal.timeout(timeoutMs),
      })
      const json = await res.json()
      if (!res.ok || json.error) {
        throw new Error(json.error?.message ?? `HTTP ${res.status}`)
      }
      const hex = json.result
      if (typeof hex !== 'string' || !/^0x[0-9a-f]+$/i.test(hex)) {
        throw new Error(`invalid eth_blockNumber result: ${String(hex)}`)
      }
      return hex.toLowerCase()
    } catch (err) {
      lastErr = err
      const name = err && typeof err === 'object' && 'name' in err ? String(err.name) : ''
      const retryable = name === 'TimeoutError' || name === 'AbortError' || name === 'TypeError'
      if (!retryable || attempt === attempts) {
        const detail = err instanceof Error ? err.message : String(err)
        throw new Error(`eth_blockNumber failed for ${rpcUrl} (attempt ${attempt}/${attempts}): ${detail}`)
      }
      await sleep(400 * attempt)
    }
  }
  throw new Error(`eth_blockNumber failed for ${rpcUrl}: ${String(lastErr)}`)
}

/**
 * @param {{
 *   anvilRpcUrl?: string
 *   backendOrigin?: string
 *   frontendOrigin?: string
 *   timeoutMs?: number
 *   probeFrontend?: boolean
 *   probeForkState?: boolean
 * }} [options]
 */
export async function probeAnvilRpcParity(options = {}) {
  ensurePlaywrightLoopbackBypassesProxy()
  const restoreProxy = suspendProxyEnvForLoopbackProbes()
  try {
    const anvilRpcUrl = (options.anvilRpcUrl ?? process.env.REACT_APP_LOCAL_ANVIL_RPC_1 ?? DEFAULT_ANVIL_RPC).replace(
      /\/$/,
      '',
    )
    const backendOrigin = (options.backendOrigin ?? process.env.BACKEND_ORIGIN ?? DEFAULT_BACKEND).replace(/\/$/, '')
    const frontendOrigin = (options.frontendOrigin ?? process.env.REACT_APP_DOMAIN ?? DEFAULT_FRONTEND).replace(
      /\/$/,
      '',
    )
    const timeoutMs = options.timeoutMs ?? 15_000
    const probeFrontend = options.probeFrontend !== false
    const probeForkState = options.probeForkState !== false

    const anvilBlock = await fetchEthBlockNumber(anvilRpcUrl, timeoutMs)
    const backendBlock = await fetchEthBlockNumber(`${backendOrigin}/api/rpc?chainId=1`, timeoutMs)

    /** @type {{ label: string, block: string } | null} */
    let frontend = null
    if (probeFrontend) {
      const frontendBlock = await fetchEthBlockNumber(`${frontendOrigin}/api/rpc?chainId=1`, timeoutMs)
      frontend = { label: 'frontend /api/rpc', block: frontendBlock }
    }

    /** @type {{ ok: boolean; reason?: string; details?: Record<string, unknown> } | null} */
    let forkStateConformance = null
    if (probeForkState) {
      forkStateConformance = await probeAnvilForkStateConformance(anvilRpcUrl, { timeoutMs })
    }

    const backendOk = backendBlock === anvilBlock
    const frontendOk = !frontend || frontend.block === anvilBlock
    const forkStateOk = !forkStateConformance || forkStateConformance.ok

    return {
      ok: backendOk && frontendOk && forkStateOk,
      anvilRpcUrl,
      backendOrigin,
      frontendOrigin,
      anvilBlock,
      backendBlock,
      frontendBlock: frontend?.block ?? null,
      backendOk,
      frontendOk,
      forkStateOk,
      forkStateConformance,
    }
  } finally {
    restoreProxy()
  }
}

/**
 * @param {Awaited<ReturnType<typeof probeAnvilRpcParity>>} result
 */
export function formatAnvilRpcParityFailure(result) {
  const lines = [
    'Backend RPC proxy is not serving the local Anvil fork.',
    `  Anvil (${result.anvilRpcUrl}): block ${result.anvilBlock}`,
    `  Backend (${result.backendOrigin}/api/rpc): block ${result.backendBlock}`,
    result.frontendBlock != null
      ? `  Frontend (${result.frontendOrigin}/api/rpc): block ${result.frontendBlock}`
      : null,
  ]
  if (result.forkStateConformance && !result.forkStateConformance.ok) {
    lines.push(
      `  Fork state conformance: FAIL (${result.forkStateConformance.reason ?? 'unknown'})`,
      '  Historical/account/storage/eth_call capability is missing — restart Anvil with a capable fork URL.',
    )
  }
  lines.push(
    '',
    'Wallet balance reads and swap quotes will fail until the backend uses Anvil.',
    'Official fix: restart Terminal 1 stack so Backend picks up Playwright env:',
    '  yarn workspace @uniswap/interface playwright:e2e:stack',
    '  → wait for [Frontend] stack readiness OK',
    '  yarn workspace @uniswap/interface playwright:preflight:stack',
  )
  return lines.filter(Boolean).join('\n')
}
