/**
 * Export `ERC20_ADDRESSES` (same table as `cacheWarmup.buildCommonTokensFromErc20Addresses`)
 * to `backend/src/web/erc20AddressesForLogoSync.json` for
 * `apps/web/scripts/sync-token-logos-from-tokenlist.mjs --sources=erc20Export`.
 *
 * Usage (from repo root):
 *   yarn workspace backend export:erc20-for-logo-sync
 *
 * Env:
 *   OUTPUT_JSON — override output path (default: backend/src/web/erc20AddressesForLogoSync.json)
 */

import fs from 'fs'
import path from 'path'
import { CHAIN_TO_CHAIN_ID, ERC20_ADDRESSES } from '../constants/chainAddresses.js'
import { Chain } from '../types/chain.js'
import { getBackendWebDir } from '../utils/runtimePaths.js'

function buildPayload(): {
  generatedAt: string
  source: string
  description: string
  tokens: Array<{ chainId: number; chain: string; symbol: string; address: string }>
} {
  const tokens: Array<{ chainId: number; chain: string; symbol: string; address: string }> = []
  for (const [chain, map] of Object.entries(ERC20_ADDRESSES)) {
    if (!map || typeof map !== 'object') {
      continue
    }
    const chainId = CHAIN_TO_CHAIN_ID[chain as Chain]
    if (chainId === undefined) {
      continue
    }
    const isSolana = chain === Chain.Solana
    for (const [symbol, address] of Object.entries(map)) {
      if (typeof address !== 'string') {
        continue
      }
      tokens.push({
        chainId,
        chain,
        symbol,
        address: isSolana ? address : address.toLowerCase(),
      })
    }
  }
  return {
    generatedAt: new Date().toISOString(),
    source: 'constants/chainAddresses.ERC20_ADDRESSES',
    description:
      'Aligned with graphql/utils/cacheWarmup.ts buildCommonTokensFromErc20Addresses(); refresh when ERC20_ADDRESSES changes.',
    tokens,
  }
}

function main(): void {
  const outPath =
    process.env.OUTPUT_JSON?.trim() || path.join(getBackendWebDir(), 'erc20AddressesForLogoSync.json')
  const payload = buildPayload()
  fs.mkdirSync(path.dirname(outPath), { recursive: true })
  fs.writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
  console.log(`Wrote ${outPath} (${payload.tokens.length} entries)`)
}

main()
