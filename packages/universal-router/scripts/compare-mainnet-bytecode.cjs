#!/usr/bin/env node
/**
 * Compare locally compiled UniversalRouter bytecode with mainnet UniversalRouterV2.
 *
 * Usage (from packages/universal-router):
 *   node scripts/compare-mainnet-bytecode.cjs
 *   node scripts/compare-mainnet-bytecode.cjs --artifact forge
 *
 * Requires RPC (INFURA_API_KEY / INFURA_KEY / REACT_APP_INFURA_KEY or FORK_URL).
 * Exits 0 when on-chain code matches local artifact (metadata-stripped and/or immutables masked).
 * On-chain eth_getCode includes constructor-written immutables; compiled artifacts use zero placeholders.
 */
const fs = require('fs')
const path = require('path')

const PACKAGE_ROOT = path.resolve(__dirname, '..')
require(path.join(PACKAGE_ROOT, '../../scripts/load-env-defaults.cjs'))()
const { ensureTrack } = require('./ur-sync-track.cjs')
ensureTrack('mainnet', { strict: true })

const MAINNET_UR_V2 = '0x66a9893cc07d91d95644aedd05d03f95e1dba8af'

const ARTIFACT_PATHS = {
  hardhat: path.join(
    PACKAGE_ROOT,
    'artifacts/contracts/UniversalRouter.sol/UniversalRouter.json',
  ),
  forge: path.join(PACKAGE_ROOT, 'out/UniversalRouter.sol/UniversalRouter.json'),
}

function normalizeHex(hex) {
  if (!hex || typeof hex !== 'string') return ''
  const h = hex.startsWith('0x') ? hex.slice(2) : hex
  return h.toLowerCase()
}

/** Strip Solidity CBOR metadata suffix when present (ipfs / bzzr0 / bzzr1). */
function stripMetadata(hex) {
  const h = normalizeHex(hex)
  const patterns = [
    /a2646970667358[0-9a-f]+$/i,
    /a265627a7a723158[0-9a-f]+$/i,
    /a2656970667358[0-9a-f]+$/i,
  ]
  for (const re of patterns) {
    const match = h.match(re)
    if (match && match.index !== undefined) {
      return h.slice(0, match.index)
    }
  }
  return h
}

const PINNED_IMMUTABLE_REFS = path.join(
  __dirname,
  'mainnet-universal-router-immutable-references.json',
)

function readImmutableReferences() {
  const forgePath = ARTIFACT_PATHS.forge
  if (fs.existsSync(forgePath)) {
    const artifact = JSON.parse(fs.readFileSync(forgePath, 'utf8'))
    const refs = artifact.deployedBytecode?.immutableReferences
    if (refs && typeof refs === 'object') {
      return refs
    }
  }
  if (fs.existsSync(PINNED_IMMUTABLE_REFS)) {
    return JSON.parse(fs.readFileSync(PINNED_IMMUTABLE_REFS, 'utf8'))
  }
  return null
}

/** Zero immutable slots so chain code (filled) can match local artifact (placeholders). */
function maskImmutables(hex, immutableReferences) {
  if (!immutableReferences) return normalizeHex(hex)
  const chars = normalizeHex(hex).split('')
  for (const locations of Object.values(immutableReferences)) {
    for (const { start, length } of locations) {
      const hexStart = start * 2
      const hexEnd = hexStart + length * 2
      for (let i = hexStart; i < hexEnd && i < chars.length; i++) {
        chars[i] = '0'
      }
    }
  }
  return chars.join('')
}

function readLocalBytecode(artifactKind) {
  const artifactPath = ARTIFACT_PATHS[artifactKind]
  if (!fs.existsSync(artifactPath)) {
    throw new Error(
      `Missing ${artifactKind} artifact at ${artifactPath}. Run: yarn workspace @laotl5342/universal-router compile`,
    )
  }
  const artifact = JSON.parse(fs.readFileSync(artifactPath, 'utf8'))
  const raw = artifact.deployedBytecode
  const bytecode =
    typeof raw === 'string'
      ? raw
      : raw && typeof raw.object === 'string'
        ? raw.object
        : null
  if (!bytecode || bytecode === '0x') {
    throw new Error(`No deployedBytecode in ${artifactPath} (run compile first)`)
  }
  return bytecode
}

function resolveRpcUrl() {
  if (process.env.FORK_URL) return process.env.FORK_URL
  const key =
    process.env.INFURA_API_KEY ||
    process.env.INFURA_KEY ||
    process.env.REACT_APP_INFURA_KEY ||
    ''
  if (key) return `https://mainnet.infura.io/v3/${key}`
  return null
}

async function fetchOnChainBytecode(address, rpcUrl) {
  const res = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'eth_getCode',
      params: [address, 'latest'],
    }),
  })
  if (!res.ok) {
    throw new Error(`RPC HTTP ${res.status}`)
  }
  const json = await res.json()
  if (json.error) {
    throw new Error(json.error.message || JSON.stringify(json.error))
  }
  const code = json.result
  if (!code || code === '0x') {
    throw new Error(`No bytecode at ${address}`)
  }
  return code
}

function compare(label, onChain, local, immutableReferences) {
  const onFull = normalizeHex(onChain)
  const localFull = normalizeHex(local)
  const onStripped = stripMetadata(onChain)
  const localStripped = stripMetadata(local)
  const onMasked = maskImmutables(onStripped, immutableReferences)
  const localMasked = maskImmutables(localStripped, immutableReferences)

  const fullMatch = onFull === localFull
  const strippedMatch = onStripped === localStripped
  const immutablesMaskedMatch = onMasked === localMasked

  console.log(`\n[${label}]`)
  console.log(`  on-chain length: ${onFull.length / 2} bytes`)
  console.log(`  local length:    ${localFull.length / 2} bytes`)
  console.log(`  full match:      ${fullMatch ? 'yes' : 'no'}`)
  console.log(`  stripped match:  ${strippedMatch ? 'yes' : 'no'}`)
  console.log(`  immutables masked match: ${immutablesMaskedMatch ? 'yes' : 'no'}`)

  if (!fullMatch && !strippedMatch && !immutablesMaskedMatch) {
    const minLen = Math.min(onMasked.length, localMasked.length)
    let firstDiff = -1
    for (let i = 0; i < minLen; i += 2) {
      if (onMasked.slice(i, i + 2) !== localMasked.slice(i, i + 2)) {
        firstDiff = i / 2
        break
      }
    }
    if (firstDiff >= 0) {
      console.log(`  first diff (immutables masked, byte offset): ${firstDiff}`)
    } else if (onMasked.length !== localMasked.length) {
      console.log(
        `  masked lengths differ: ${onMasked.length / 2} vs ${localMasked.length / 2}`,
      )
    }
  }

  return { fullMatch, strippedMatch, immutablesMaskedMatch }
}

async function main() {
  const artifactArg = process.argv.find((a) => a.startsWith('--artifact='))
  const artifactKind = artifactArg ? artifactArg.split('=')[1] : 'hardhat'
  if (!ARTIFACT_PATHS[artifactKind]) {
    console.error(`Unknown --artifact=${artifactKind} (use hardhat or forge)`)
    process.exit(1)
  }

  const rpcUrl = resolveRpcUrl()
  if (!rpcUrl) {
    console.error(
      'Set FORK_URL or INFURA_API_KEY / INFURA_KEY / REACT_APP_INFURA_KEY to fetch mainnet bytecode.',
    )
    process.exit(1)
  }

  const address = (process.env.UR_COMPARE_ADDRESS || MAINNET_UR_V2).toLowerCase()
  console.log(`Comparing UniversalRouter at ${address}`)
  console.log(`RPC: ${rpcUrl.replace(/\/v3\/[^/]+$/, '/v3/<redacted>')}`)

  const onChain = await fetchOnChainBytecode(address, rpcUrl)
  const local = readLocalBytecode(artifactKind)
  const immutableReferences = readImmutableReferences()

  const primary = compare(`local (${artifactKind})`, onChain, local, immutableReferences)

  let forgeNote = ''
  if (artifactKind === 'hardhat' && fs.existsSync(ARTIFACT_PATHS.forge)) {
    const forgeLocal = readLocalBytecode('forge')
    compare('local (forge)', onChain, forgeLocal, immutableReferences)
    const hh = normalizeHex(local)
    const fg = normalizeHex(forgeLocal)
    if (hh !== fg) {
      forgeNote = 'hardhat vs forge local bytecode differ — align compile settings before deploy.'
    }
  }

  if (primary.strippedMatch || primary.immutablesMaskedMatch) {
    console.log(
      '\nOK: local bytecode matches mainnet' +
        (primary.strippedMatch ? ' (exact).' : ' (immutables masked; on-chain slots hold deploy addresses).'),
    )
    process.exit(0)
  }

  console.log('\nFAIL: local bytecode does not match mainnet UniversalRouterV2.')
  if (forgeNote) console.log(forgeNote)
  console.log(
    'Restore + verify: yarn workspace @laotl5342/universal-router check:ur-mainnet:restore',
  )
  console.log('Repo root: yarn g:check:ur-mainnet')
  console.log(
    'Manual: yarn workspace @laotl5342/universal-router sync:mainnet && yarn compile && yarn verify:mainnet-bytecode',
  )
  console.log(
    'contracts/ must match deploy commit e1848a7a (pre–RouteSigner/minHop), optimizer_runs 44444444, solc 0.8.26.',
  )
  process.exit(1)
}

main().catch((err) => {
  console.error(err.message || err)
  process.exit(1)
})
