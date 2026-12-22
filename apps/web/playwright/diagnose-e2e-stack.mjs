/**
 * Playwright E2E stack probe — run before debugging wallet failures.
 *
 * Usage:
 *   yarn workspace @uniswap/interface playwright:diagnose:stack
 *   yarn g:playwright:diagnose:stack
 *
 * Prereq (manual stack): Anvil + backend + E2E frontend via playwright:e2e:* scripts.
 * Or let `yarn playwright:test` start webServer entries automatically.
 *
 * Windows PowerShell: do NOT use bare `Invoke-WebRequest` without `-UseBasicParsing`.
 * WinINet/IE mode ignores `TimeoutSec` and can hang forever on user-interaction/progress
 * UI even when `:3000/:4000/:8545` are healthy. Prefer this script, or:
 *   Invoke-WebRequest ... -UseBasicParsing -TimeoutSec 5
 *   curl.exe --max-time 5 ...
 */
import { ensurePlaywrightLoopbackBypassesProxy } from './e2e-local-proxy-bypass.mjs'
import { formatAnvilRpcParityFailure, probeAnvilRpcParity } from './probe-anvil-rpc-parity.mjs'

ensurePlaywrightLoopbackBypassesProxy()
const FRONTEND = (process.env.REACT_APP_DOMAIN || process.env.DOMAIN || 'http://127.0.0.1:3000').replace(
  /\/$/,
  '',
)
const BACKEND = (process.env.REACT_APP_BACKEND_BASE_URL || process.env.BACKEND_BASE_URL || 'http://127.0.0.1:4000').replace(
  /\/$/,
  '',
)
const ANVIL = process.env.REACT_APP_LOCAL_ANVIL_RPC_1 || 'http://127.0.0.1:8545'
const RPC_STUB = (process.env.REACT_APP_DEV_RPC_STUB_URL || '').trim()

async function probe(label, url, init) {
  const started = Date.now()
  try {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000) })
    const text = await res.text()
    return {
      label,
      ok: res.ok,
      status: res.status,
      ms: Date.now() - started,
      body: text.slice(0, 160),
    }
  } catch (error) {
    return {
      label,
      ok: false,
      status: null,
      ms: Date.now() - started,
      body: error instanceof Error ? error.message : String(error),
    }
  }
}

const ethChainIdBody = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] })
const postJson = { method: 'POST', headers: { 'content-type': 'application/json' }, body: ethChainIdBody }

const results = await Promise.all([
  probe('Anvil :8545 eth_chainId', ANVIL, postJson),
  probe('Backend /health', `${BACKEND}/health`, { method: 'GET' }),
  probe('Backend /health/explore', `${BACKEND}/health/explore`, { method: 'GET' }),
  probe('Backend /health/startup', `${BACKEND}/health/startup`, { method: 'GET' }),
  probe('Frontend /__dev/e2e-ready', `${FRONTEND}/__dev/e2e-ready`, { method: 'GET' }),
  probe('Backend POST /api/rpc?chainId=1', `${BACKEND}/api/rpc?chainId=1`, postJson),
  probe('Frontend POST /api/rpc?chainId=1 (CRA proxy)', `${FRONTEND}/api/rpc?chainId=1`, postJson),
  RPC_STUB
    ? probe('rpc-stub POST /api/rpc?chainId=1', `${RPC_STUB}/api/rpc?chainId=1`, postJson)
    : Promise.resolve({ label: 'rpc-stub (REACT_APP_DEV_RPC_STUB_URL unset)', ok: true, status: 'skip', ms: 0, body: '' }),
])

console.log('Playwright E2E stack probe')
console.log(`  frontend=${FRONTEND}`)
console.log(`  backend=${BACKEND}`)
console.log(`  anvil=${ANVIL}`)
console.log(`  REACT_APP_DEV_RPC_STUB_URL=${RPC_STUB || '(empty — /api/rpc uses backend via setupProxy)'}`)
console.log('')

for (const row of results) {
  const status = row.status === 'skip' ? 'skip' : row.status ?? 'ERR'
  console.log(`${row.ok ? 'OK' : 'FAIL'}  ${row.label}  [${status}] ${row.ms}ms`)
  if (!row.ok && row.body) {
    console.log(`       ${row.body}`)
  } else if (row.ok && row.body && row.label.includes('eth_chainId')) {
    console.log(`       ${row.body}`)
  }
}

const frontendRpc = results.find((r) => r.label.startsWith('Frontend POST'))
if (frontendRpc && !frontendRpc.ok) {
  console.log('')
  console.log('Likely cause: setupProxy routes /api/rpc to dead rpc-stub (:4001).')
  console.log('Fix: Playwright frontend must set REACT_APP_DEV_RPC_STUB_URL="" (see start-frontend-e2e.mjs).')
  process.exitCode = 1
} else {
  const parity = await probeAnvilRpcParity()
  if (!parity.ok) {
    console.log('')
    console.log(formatAnvilRpcParityFailure(parity))
    process.exitCode = 1
  } else {
    console.log('')
    console.log(`Anvil RPC parity OK (block ${parity.anvilBlock})`)
    console.log('Wallet connect probe: yarn workspace @uniswap/interface playwright:diagnose:wallet')
    console.log('Full diagnose (stack + wallet): yarn g:playwright:diagnose')
  }
}
