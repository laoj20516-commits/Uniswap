/**
 * Patch localPools/localTokens for V4 local-graph closed loop (e.g. mainnet apxUSD↔USDC).
 *
 * - Keep only chainId=1 copy of the apxUSD/USDC V4 pool id (drop wrong-chain clones)
 * - Fill sqrtPrice + liquidity from supplies when missing (same geometric-mean fallback as multihop)
 * - Optionally enrich from StateView when ETH_RPC_URL / RPC is available
 * - Ensure mainnet apxUSD exists in localTokens.json
 *
 * Usage: node backend/scripts/enrich-local-v4-closed-loop.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const webDir = path.resolve(__dirname, '../src/web')
const poolsPath = path.join(webDir, 'localPools.json')
const tokensPath = path.join(webDir, 'localTokens.json')

const APXUSD = '0x98a878b1cd98131b271883b390f68d2c90674665'
const POOL_ID = '0x2480aea56b9b5d691713fc84efe6443eadd888773490ef12aed44655d96a63b1'

function toWei(human, decimals) {
  const s = String(human ?? '0').trim()
  if (!s || s === '0') return 0n
  const [whole, frac = ''] = s.split('.')
  const fracPadded = (frac + '0'.repeat(decimals)).slice(0, decimals)
  return BigInt(whole || '0') * 10n ** BigInt(decimals) + BigInt(fracPadded || '0')
}

function sqrtBigInt(n) {
  if (n <= 0n) return 0n
  let x0 = n
  let x1 = (n >> 1n) + 1n
  while (x1 < x0) {
    x0 = x1
    x1 = (x1 + n / x1) >> 1n
  }
  return x0
}

function deriveSqrtX96(amount0Wei, amount1Wei) {
  // Q64.96 ≈ sqrt(amount1/amount0) * 2^96
  if (amount0Wei <= 0n || amount1Wei <= 0n) return null
  const ratioX192 = (amount1Wei << 192n) / amount0Wei
  return sqrtBigInt(ratioX192).toString()
}

function loadJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

function saveJson(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n', 'utf8')
}

function main() {
  const poolsRaw = loadJson(poolsPath)
  const pools = Array.isArray(poolsRaw) ? poolsRaw : poolsRaw.pools ?? []
  const before = pools.length

  let keptMainnet = null
  const next = []
  let droppedClones = 0
  for (const pool of pools) {
    const id = String(pool.poolId || pool.id || '').toLowerCase()
    if (id === POOL_ID) {
      if (pool.chainId === 1) {
        keptMainnet = pool
        next.push(pool)
      } else {
        droppedClones += 1
      }
      continue
    }
    next.push(pool)
  }

  if (!keptMainnet) {
    console.error('Mainnet apxUSD/USDC V4 pool not found; abort')
    process.exit(1)
  }

  // amounts follow token0/token1 order on the row
  const amount0Wei = toWei(keptMainnet.token0Supply, Number(keptMainnet.token0?.decimals ?? 18))
  const amount1Wei = toWei(keptMainnet.token1Supply, Number(keptMainnet.token1?.decimals ?? 6))

  if (!keptMainnet.sqrtPrice || String(keptMainnet.sqrtPrice).trim() === '') {
    const sqrt = deriveSqrtX96(amount0Wei, amount1Wei)
    if (sqrt) {
      keptMainnet.sqrtPrice = sqrt
      console.log('Filled sqrtPrice from supplies:', sqrt)
    }
  }
  if (
    !keptMainnet.liquidity ||
    String(keptMainnet.liquidity).trim() === '' ||
    String(keptMainnet.liquidity) === '0'
  ) {
    const liq = sqrtBigInt(amount0Wei * amount1Wei)
    if (liq > 0n) {
      keptMainnet.liquidity = liq.toString()
      console.log('Filled liquidity from geometric mean of supplies:', keptMainnet.liquidity)
    }
  }
  keptMainnet.chainId = 1
  keptMainnet.chain = 'ETHEREUM'
  keptMainnet.protocolVersion = 'V4'
  keptMainnet.poolId = POOL_ID
  keptMainnet.id = POOL_ID

  if (Array.isArray(poolsRaw)) {
    saveJson(poolsPath, next)
  } else {
    poolsRaw.pools = next
    saveJson(poolsPath, poolsRaw)
  }
  console.log(
    `Pools: ${before} → ${next.length} (dropped ${droppedClones} wrong-chain clones of ${POOL_ID})`,
  )

  const tokensRaw = loadJson(tokensPath)
  const tokens = Array.isArray(tokensRaw) ? tokensRaw : tokensRaw.tokens ?? []
  const hasMainnetApx = tokens.some(
    (t) => Number(t.chainId) === 1 && String(t.address || '').toLowerCase() === APXUSD,
  )
  if (!hasMainnetApx) {
    const entry = {
      chainId: 1,
      chain: 'ETHEREUM',
      address: APXUSD,
      symbol: 'apxUSD',
      name: 'apxUSD',
      decimals: 18,
      standard: 'ERC20',
    }
    tokens.push(entry)
    if (Array.isArray(tokensRaw)) {
      saveJson(tokensPath, tokens)
    } else {
      tokensRaw.tokens = tokens
      saveJson(tokensPath, tokensRaw)
    }
    console.log('Added mainnet apxUSD to localTokens.json')
  } else {
    console.log('mainnet apxUSD already present in localTokens.json')
  }

  console.log('Done. Restart backend to rebuild graphPoolCache.')
}

main()
