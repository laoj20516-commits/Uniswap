#!/usr/bin/env node
/**
 * Sync EVM SpokePool / periphery addresses from Across official deployed-addresses.json.
 * Source: https://github.com/across-protocol/contracts/blob/master/broadcast/deployed-addresses.json
 */
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const OUT = path.join(__dirname, '..', 'data', 'deployed-spoke-pools.json')
const SOURCE =
  'https://raw.githubusercontent.com/across-protocol/contracts/master/broadcast/deployed-addresses.json'

const CONTRACT_KEYS = [
  'SpokePool',
  'SpokePoolPeriphery',
  'MulticallHandler',
  'CounterfactualDepositSpokePool',
]

async function main() {
  const res = await fetch(SOURCE)
  if (!res.ok) {
    throw new Error(`Failed to fetch ${SOURCE}: ${res.status}`)
  }
  const data = await res.json()
  const chains = {}
  for (const [chainId, chain] of Object.entries(data.chains ?? {})) {
    const entry = { chainName: chain.chain_name }
    let hasEvm = false
    for (const key of CONTRACT_KEYS) {
      const addr = chain.contracts?.[key]?.address
      if (typeof addr === 'string' && /^0x[a-fA-F0-9]{40}$/.test(addr)) {
        entry[key] = addr
        hasEvm = true
      }
    }
    if (hasEvm) {
      chains[chainId] = entry
    }
  }
  const payload = {
    source: SOURCE,
    syncedAt: new Date().toISOString().slice(0, 10),
    chains,
  }
  fs.mkdirSync(path.dirname(OUT), { recursive: true })
  fs.writeFileSync(OUT, `${JSON.stringify(payload, null, 2)}\n`)
  console.log(`[sync-deployed-spoke-pools] wrote ${Object.keys(chains).length} chains → ${OUT}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
