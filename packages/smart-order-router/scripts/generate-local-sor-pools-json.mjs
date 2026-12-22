/**
 * Generate packages/smart-order-router/v3pools.json + v4pools.json for AlphaRouter local-file providers.
 *
 * Preferred source: backend/src/web/localPools.json (after yarn backfill:mainnet-v3-v4-local-pools).
 * Optional: --from-ipfs | --enrich-v4-rpc (StateView getLiquidity on mainnet).
 *
 * Usage:
 *   node packages/smart-order-router/scripts/generate-local-sor-pools-json.mjs
 *   node packages/smart-order-router/scripts/generate-local-sor-pools-json.mjs --chain-id=1 --enrich-v4-rpc
 */
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const SOR_ROOT = path.resolve(__dirname, '..')
const REPO_ROOT = path.resolve(SOR_ROOT, '../..')
const DEFAULT_LOCAL_POOLS = path.join(REPO_ROOT, 'backend/src/web/localPools.json')
const OUT_V3 = path.join(SOR_ROOT, 'v3pools.json')
const OUT_V4 = path.join(SOR_ROOT, 'v4pools.json')

const ADDRESS_ZERO = '0x0000000000000000000000000000000000000000'
/** Mainnet StateView — packages/smart-order-router STATE_VIEW_ADDRESSES[1] */
const MAINNET_STATE_VIEW = '0x7ffe42c4a5deea5b0fec41c94c136cf115597227'
const DEFAULT_TICK_SPACING_BY_FEE = {
  100: 1,
  200: 4,
  300: 6,
  400: 8,
  500: 10,
  2500: 50,
  3000: 60,
  10000: 200,
  8388608: 60,
}

function loadDotEnvDefaults() {
  const envPath = path.join(REPO_ROOT, '.env.defaults')
  if (!fs.existsSync(envPath)) {
    return
  }
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const t = line.trim()
    if (!t || t.startsWith('#')) {
      continue
    }
    const i = t.indexOf('=')
    if (i <= 0) {
      continue
    }
    const k = t.slice(0, i).trim()
    const v = t.slice(i + 1).trim()
    if (process.env[k] === undefined) {
      process.env[k] = v
    }
  }
}

function parseArgs(argv) {
  let chainId = 1
  let fromIpfs = false
  let enrichV4Rpc = false
  let localPoolsPath = DEFAULT_LOCAL_POOLS
  let rpcUrl = ''
  for (const a of argv) {
    if (a === '--from-ipfs') {
      fromIpfs = true
    } else if (a === '--enrich-v4-rpc') {
      enrichV4Rpc = true
    } else if (a.startsWith('--chain-id=')) {
      chainId = Number(a.slice('--chain-id='.length))
    } else if (a.startsWith('--local-pools=')) {
      localPoolsPath = path.resolve(a.slice('--local-pools='.length))
    } else if (a.startsWith('--rpc-url=')) {
      rpcUrl = a.slice('--rpc-url='.length).trim()
    }
  }
  return { chainId, fromIpfs, enrichV4Rpc, localPoolsPath, rpcUrl }
}

function amountValue(raw) {
  if (raw && typeof raw === 'object' && 'value' in raw) {
    const n = Number(raw.value)
    return Number.isFinite(n) ? n : 0
  }
  const n = Number(raw)
  return Number.isFinite(n) ? n : 0
}

function tokenAddress(token) {
  if (!token || typeof token !== 'object') {
    return null
  }
  if (typeof token.address === 'string' && token.address.trim()) {
    return token.address.toLowerCase()
  }
  if (typeof token.id === 'string' && token.id.trim()) {
    const parts = token.id.split(':')
    return (parts.length > 1 ? parts[parts.length - 1] : token.id).toLowerCase()
  }
  return null
}

function tickSpacingForFee(fee) {
  const mapped = DEFAULT_TICK_SPACING_BY_FEE[fee]
  return mapped !== undefined ? mapped : 60
}

function resolveHooks(pool) {
  if (typeof pool.hooks === 'string' && /^0x[a-f0-9]{40}$/i.test(pool.hooks.trim())) {
    return pool.hooks.trim().toLowerCase()
  }
  if (typeof pool.hook === 'string' && /^0x[a-f0-9]{40}$/i.test(pool.hook.trim())) {
    return pool.hook.trim().toLowerCase()
  }
  if (pool.hook && typeof pool.hook === 'object' && typeof pool.hook.address === 'string') {
    const a = pool.hook.address.trim().toLowerCase()
    if (/^0x[a-f0-9]{40}$/.test(a)) {
      return a
    }
  }
  return ADDRESS_ZERO
}

function toV3Row(pool) {
  const t0 = tokenAddress(pool.token0)
  const t1 = tokenAddress(pool.token1)
  const id = typeof pool.address === 'string' ? pool.address : pool.id
  if (!t0 || !t1 || !id) {
    return null
  }
  const tvlUSD = amountValue(pool.totalValueLockedUSD ?? pool.tvlUSD)
  const tvlETH = amountValue(pool.totalValueLockedETH ?? pool.tvlETH) || (tvlUSD > 0 ? tvlUSD / 2500 : 0)
  return {
    id: String(id).toLowerCase(),
    feeTier: String(pool.feeTier ?? pool.fee ?? 3000),
    liquidity: String(pool.liquidity ?? '0'),
    token0: { id: t0 },
    token1: { id: t1 },
    tvlETH,
    tvlUSD,
  }
}

function padBytes32Id(idRaw) {
  const hex = String(idRaw).trim().toLowerCase().replace(/^0x/, '')
  if (!/^[0-9a-f]+$/.test(hex) || hex.length === 0 || hex.length > 64) {
    return null
  }
  return `0x${hex.padStart(64, '0')}`
}

function toV4Row(pool) {
  const t0 = tokenAddress(pool.token0)
  const t1 = tokenAddress(pool.token1)
  const id = padBytes32Id(typeof pool.poolId === 'string' ? pool.poolId : pool.id)
  if (!t0 || !t1 || !id) {
    return null
  }
  const fee = Number(pool.feeTier ?? pool.fee ?? 3000)
  const hooks = resolveHooks(pool)
  const tvlUSD = amountValue(pool.totalValueLockedUSD ?? pool.tvlUSD)
  const tvlETH = amountValue(pool.totalValueLockedETH ?? pool.tvlETH) || (tvlUSD > 0 ? tvlUSD / 2500 : 0)
  const tickSpacing =
    pool.tickSpacing !== undefined && pool.tickSpacing !== null && String(pool.tickSpacing).trim() !== ''
      ? String(pool.tickSpacing)
      : String(tickSpacingForFee(fee))
  return {
    id,
    feeTier: String(pool.feeTier ?? pool.fee ?? 3000),
    tickSpacing,
    hooks,
    liquidity: String(pool.liquidity ?? '0'),
    token0: {
      id: t0,
      symbol: typeof pool.token0?.symbol === 'string' ? pool.token0.symbol : undefined,
      name: typeof pool.token0?.name === 'string' ? pool.token0.name : undefined,
      decimals: String(pool.token0?.decimals ?? 18),
    },
    token1: {
      id: t1,
      symbol: typeof pool.token1?.symbol === 'string' ? pool.token1.symbol : undefined,
      name: typeof pool.token1?.name === 'string' ? pool.token1.name : undefined,
      decimals: String(pool.token1?.decimals ?? 18),
    },
    tvlETH,
    tvlUSD,
  }
}

async function fetchIpfs(protocol, network) {
  const urls = [
    `https://cloudflare-ipfs.com/ipns/api.uniswap.org/v1/pools/${protocol}/${network}.json`,
    `https://ipfs.io/ipns/api.uniswap.org/v1/pools/${protocol}/${network}.json`,
  ]
  for (const url of urls) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(120_000) })
      if (!res.ok) {
        console.warn(`[ipfs] ${url} -> ${res.status}`)
        continue
      }
      const data = await res.json()
      if (!Array.isArray(data)) {
        throw new Error(`Expected array from ${url}`)
      }
      console.log(`[ipfs] ${protocol} ${data.length} pools from ${url}`)
      return data
    } catch (e) {
      console.warn(`[ipfs] ${url} failed:`, e instanceof Error ? e.message : String(e))
    }
  }
  return null
}

function fromLocalPools(localPoolsPath, chainId) {
  if (!fs.existsSync(localPoolsPath)) {
    throw new Error(`localPools not found: ${localPoolsPath}`)
  }
  const arr = JSON.parse(fs.readFileSync(localPoolsPath, 'utf8'))
  if (!Array.isArray(arr)) {
    throw new Error(`localPools must be a JSON array: ${localPoolsPath}`)
  }
  const v3 = []
  const v4 = []
  for (const pool of arr) {
    if (Number(pool.chainId) !== chainId) {
      continue
    }
    const ver = String(pool.protocolVersion || '').toUpperCase()
    if (ver === 'V3') {
      const row = toV3Row(pool)
      if (row) {
        v3.push(row)
      }
    } else if (ver === 'V4') {
      const row = toV4Row(pool)
      if (row) {
        v4.push(row)
      }
    }
  }
  return { v3, v4 }
}

function encodeGetLiquidityCalldata(poolId) {
  // getLiquidity(bytes32) — Interface.getSighash = 0xfa6793d5
  return `0xfa6793d5${poolId.slice(2).padStart(64, '0')}`
}

async function ethCall(rpcUrl, to, data) {
  const res = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'eth_call',
      params: [{ to, data }, 'latest'],
    }),
    signal: AbortSignal.timeout(15_000),
  })
  const json = await res.json()
  if (json.error) {
    throw new Error(json.error.message || JSON.stringify(json.error))
  }
  return json.result
}

async function enrichV4Liquidity(v4, rpcUrl) {
  let updated = 0
  let failed = 0
  const concurrency = 8
  for (let i = 0; i < v4.length; i += concurrency) {
    const batch = v4.slice(i, i + concurrency)
    await Promise.all(
      batch.map(async (pool) => {
        try {
          const result = await ethCall(rpcUrl, MAINNET_STATE_VIEW, encodeGetLiquidityCalldata(pool.id))
          if (typeof result === 'string' && result.startsWith('0x') && result.length >= 66) {
            const liq = BigInt(result).toString()
            if (liq !== '0' || pool.liquidity === '0') {
              pool.liquidity = liq
              if (liq !== '0') {
                updated++
              }
            }
          }
        } catch {
          failed++
        }
      }),
    )
  }
  console.log(`[enrich-v4-rpc] liquidity updated=${updated} failed=${failed} total=${v4.length}`)
}

async function main() {
  loadDotEnvDefaults()
  const { chainId, fromIpfs, enrichV4Rpc, localPoolsPath, rpcUrl } = parseArgs(process.argv.slice(2))
  let v3
  let v4

  if (fromIpfs) {
    const network = chainId === 1 ? 'mainnet' : String(chainId)
    v3 = (await fetchIpfs('v3', network)) ?? []
    v4 = (await fetchIpfs('v4', network)) ?? []
    if (v3.length === 0 && v4.length === 0) {
      throw new Error('IPFS fetch failed for both v3 and v4; retry without --from-ipfs to use localPools.json')
    }
  } else {
    ;({ v3, v4 } = fromLocalPools(localPoolsPath, chainId))
  }

  if (enrichV4Rpc) {
    if (chainId !== 1) {
      throw new Error('--enrich-v4-rpc currently supports mainnet (chain-id=1) only')
    }
    const url =
      rpcUrl ||
      process.env.RPC_URL_1?.trim() ||
      process.env.REACT_APP_LOCAL_ANVIL_RPC_1?.trim() ||
      'https://ethereum.publicnode.com'
    await enrichV4Liquidity(v4, url)
  }

  fs.writeFileSync(OUT_V3, JSON.stringify(v3))
  fs.writeFileSync(OUT_V4, JSON.stringify(v4))
  console.log(`Wrote ${OUT_V3} (${v3.length} pools, chainId=${chainId})`)
  console.log(`Wrote ${OUT_V4} (${v4.length} pools, chainId=${chainId})`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
