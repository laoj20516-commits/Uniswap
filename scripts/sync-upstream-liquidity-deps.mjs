#!/usr/bin/env node
/**
 * Download minimal non-chart Liquidity deps needed by D3 charts.
 */
import fs from 'node:fs'
import path from 'node:path'
import https from 'node:https'

const ROOT = path.resolve(import.meta.dirname, '..')
const OUT_ROOT = path.join(ROOT, 'apps', 'web', 'src')
const COMMIT = process.env.UPSTREAM_COMMIT || 'da6d36f71c4d2fd665b0aae1a052a4ffda917b31'
const RAW = `https://raw.githubusercontent.com/Uniswap/interface/${COMMIT}/`

const FILES = [
  'apps/web/src/features/Liquidity/utils/currency.ts',
  'apps/web/src/features/Liquidity/utils/getTickToPrice.ts',
  'apps/web/src/features/Liquidity/utils/getPoolIdOrAddressFromCreatePositionInfo.ts',
  'apps/web/src/features/Liquidity/Create/RangeAmountInput.tsx',
]

/**
 * Not synced: carries local hardening on top of upstream and would be clobbered by a plain download.
 * - `features/Liquidity/utils/computeSurroundingTicks.ts`: WEB-3672 non-negative `liquidityActive` clamp.
 */

function fetchText(url) {
  return new Promise((resolve, reject) => {
    https
      .get(url, { headers: { 'User-Agent': 'uniswap-local-sync' } }, (res) => {
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          fetchText(res.headers.location).then(resolve, reject)
          return
        }
        if (res.statusCode !== 200) {
          reject(new Error(`HTTP ${res.statusCode} for ${url}`))
          res.resume()
          return
        }
        const chunks = []
        res.on('data', (c) => chunks.push(c))
        res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
      })
      .on('error', reject)
  })
}

function rewriteSource(src) {
  return src
    .replace(
      /from '@uniswap\/client-data-api\/dist\/data\/v1\/poolTypes_pb'/g,
      "from '@uniswap/client-pools/dist/pools/v1/types_pb'",
    )
    .replace(
      /from "@uniswap\/client-data-api\/dist\/data\/v1\/poolTypes_pb"/g,
      'from "@uniswap/client-pools/dist/pools/v1/types_pb"',
    )
}

async function main() {
  let ok = 0
  let fail = 0
  for (const repoPath of FILES) {
    const rel = repoPath.replace(/^apps\/web\/src\//, '')
    const dest = path.join(OUT_ROOT, rel)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    try {
      const raw = await fetchText(RAW + repoPath)
      fs.writeFileSync(dest, rewriteSource(raw), 'utf8')
      ok++
      process.stdout.write(`OK ${rel}\n`)
    } catch (e) {
      fail++
      process.stderr.write(`FAIL ${rel}: ${e.message}\n`)
    }
  }
  console.log(`done ok=${ok} fail=${fail}`)
  if (fail) process.exitCode = 1
}

main()
