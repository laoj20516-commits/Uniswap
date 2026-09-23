/**
 * Download logoURI from the local CoinGecko token list into mirror paths, then copy to
 * `token-logos/{chainId}_{address}.png` for tokens missing Uniswap/TrustWallet assets.
 *
 * Usage:
 *   node apps/web/scripts/sync-token-logos-coingecko-fallback.mjs --all-missing
 *   node apps/web/scripts/sync-token-logos-coingecko-fallback.mjs --all-missing --chains=1,137
 *   node apps/web/scripts/sync-token-logos-coingecko-fallback.mjs --addresses=0xabc...,0xdef...
 *   node apps/web/scripts/sync-token-logos-coingecko-fallback.mjs --from-manifest-miss
 *
 * Pair with `sync:token-logos-from-dev-log --from-manifest` (see `sync:repair-dev-log-logos`).
 */
import fs from 'node:fs'
import path from 'node:path'

import { getAppsWebRoot } from './utils/repoPaths.mjs'
import { loadUtilitiesFormatModule, loadUtilitiesSrcModule } from './utils/loadUtilitiesFormat.mjs'
import { downloadMirrorJob } from './utils/publicWebMirrorDownload.mjs'
import { mirrorJobFromLogoUri } from './utils/webMirrorPath.mjs'

const { CHAIN_ID_TO_ASSET_REPO_NETWORK } = loadUtilitiesSrcModule('environment/uniswapMirrorLogoPaths.ts')
const {
  TOKEN_ICONS_S3_EVM_MIRROR_REL_RE,
  TOKEN_LOGOS_MIRROR_REL_RE,
  UNISWAP_ASSETS_LOGO_MIRROR_REL_RE,
} = loadUtilitiesFormatModule('webMirrorLogPatterns.ts')

const TOKEN_LIST_REL = 'tokens.coingecko.com/uniswap/all.json'
const MANIFEST_FILENAME = 'dev-log-logo-sync-manifest.json'

const MIN_LOGO_BYTES = 24

/** @type {Record<string, number>} prefer mainnet when multiple chainIds share a network slug */
const NETWORK_TO_CHAIN_ID = Object.fromEntries(
  Object.entries(CHAIN_ID_TO_ASSET_REPO_NETWORK)
    .map(([id, network]) => [network, parseInt(id, 10)])
    .filter(([, network]) => network !== 'solana'),
)

function isReadableMirrorFile(absPath) {
  try {
    return fs.existsSync(absPath) && fs.statSync(absPath).isFile() && fs.statSync(absPath).size > MIN_LOGO_BYTES
  } catch {
    return false
  }
}

/**
 * @param {string} rel mirror path under public/web (no /web/ prefix)
 * @returns {{ chainId: number, address: string } | null}
 */
export function parseEvmTokenFromMirrorRel(rel) {
  const normalized = rel.replace(/\\/g, '/')
  const tokenLogos = normalized.match(TOKEN_LOGOS_MIRROR_REL_RE)
  if (tokenLogos) {
    return {
      chainId: parseInt(tokenLogos[1], 10),
      address: tokenLogos[2].toLowerCase(),
    }
  }
  const s3 = normalized.match(TOKEN_ICONS_S3_EVM_MIRROR_REL_RE)
  if (s3) {
    return { chainId: 1, address: s3[1].toLowerCase() }
  }
  const uni = normalized.match(UNISWAP_ASSETS_LOGO_MIRROR_REL_RE)
  if (uni) {
    const network = uni[1].toLowerCase()
    return {
      chainId: NETWORK_TO_CHAIN_ID[network] ?? 1,
      address: uni[2].toLowerCase(),
    }
  }
  return null
}

/**
 * Addresses from `dev-log-logo-sync-manifest.json` jobs whose mirror file is still missing.
 * @returns {Set<string>} lowercase 0x addresses
 */
export function loadMissingAddressesFromManifest(outRoot) {
  const manifestPath = path.join(outRoot, MANIFEST_FILENAME)
  if (!fs.existsSync(manifestPath)) {
    throw new Error(
      `Manifest not found: ${manifestPath}\nRun sync:token-logos-from-dev-log first (or paste a console log).`,
    )
  }
  const data = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
  /** @type {Set<string>} */
  const addresses = new Set()
  for (const entry of data.jobs ?? []) {
    const rel = String(entry.mirrorPath ?? '')
      .replace(/^\/web\//, '')
      .replace(/\\/g, '/')
    if (!rel) {
      continue
    }
    const abs = path.join(outRoot, rel)
    if (isReadableMirrorFile(abs)) {
      continue
    }
    const parsed = parseEvmTokenFromMirrorRel(rel)
    if (parsed?.address) {
      addresses.add(parsed.address)
    }
  }
  return addresses
}

function parseArgs(argv) {
  let addresses = null
  let allMissing = false
  let fromManifestMiss = false
  let chains = null
  let concurrency = 8
  let force = false

  for (const a of argv) {
    if (a === '--all-missing') {
      allMissing = true
    } else if (a === '--from-manifest-miss') {
      fromManifestMiss = true
    } else if (a === '--force') {
      force = true
    } else if (a.startsWith('--addresses=')) {
      addresses = a
        .slice('--addresses='.length)
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter((s) => /^0x[a-f0-9]{40}$/.test(s))
    } else if (a.startsWith('--chains=')) {
      chains = new Set(
        a
          .slice('--chains='.length)
          .split(',')
          .map((s) => parseInt(s.trim(), 10))
          .filter((n) => Number.isFinite(n)),
      )
    } else if (a.startsWith('--concurrency=')) {
      concurrency = Math.max(1, parseInt(a.slice('--concurrency='.length), 10) || 8)
    }
  }

  return { addresses, allMissing, fromManifestMiss, chains, concurrency, force }
}

async function runPool(items, concurrency, worker) {
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(concurrency, Math.max(1, items.length)) }, async () => {
      let idx
      while ((idx = next++) < items.length) {
        await worker(items[idx], idx)
      }
    }),
  )
}

function tokenLogosPath(outRoot, chainId, addressLower) {
  return path.join(outRoot, 'token-logos', `${chainId}_${addressLower}.png`)
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const outRoot = path.join(getAppsWebRoot(), 'public', 'web')
  const listPath = path.join(outRoot, TOKEN_LIST_REL)
  if (!fs.existsSync(listPath)) {
    console.error(`Token list missing: ${listPath}`)
    process.exit(1)
  }

  /** @type {Set<string> | null} */
  let manifestMissAddresses = null
  if (args.fromManifestMiss) {
    manifestMissAddresses = loadMissingAddressesFromManifest(outRoot)
    console.log(
      `Manifest miss: ${manifestMissAddresses.size} EVM address(es) without a readable mirror file in ${MANIFEST_FILENAME}\n`,
    )
    if (manifestMissAddresses.size === 0) {
      console.log('Nothing to fetch from CoinGecko.')
      return
    }
  }

  const supportedChains = new Set(
    Object.keys(CHAIN_ID_TO_ASSET_REPO_NETWORK)
      .map((k) => parseInt(k, 10))
      .filter((n) => Number.isFinite(n) && n !== 101),
  )
  const chainFilter = args.chains ?? supportedChains

  const list = JSON.parse(fs.readFileSync(listPath, 'utf8'))
  /** @type {{ chainId: number, address: string, logoURI: string }[]} */
  const tokens = []

  for (const t of list.tokens ?? []) {
    const chainId = typeof t.chainId === 'number' ? t.chainId : parseInt(String(t.chainId ?? ''), 10)
    if (!Number.isFinite(chainId) || !chainFilter.has(chainId)) {
      continue
    }
    const addr = String(t.address ?? '').toLowerCase()
    if (!/^0x[a-f0-9]{40}$/.test(addr)) {
      continue
    }
    if (manifestMissAddresses && !manifestMissAddresses.has(addr)) {
      continue
    }
    if (args.addresses && !args.addresses.includes(addr)) {
      continue
    }
    if (args.allMissing || args.addresses || manifestMissAddresses) {
      const dest = tokenLogosPath(outRoot, chainId, addr)
      if (!args.force && isReadableMirrorFile(dest)) {
        continue
      }
    } else if (!args.addresses) {
      console.error('Specify --all-missing, --from-manifest-miss, or --addresses=0x…')
      process.exit(1)
    }
    if (typeof t.logoURI !== 'string' || !t.logoURI.trim()) {
      continue
    }
    tokens.push({ chainId, address: addr, logoURI: t.logoURI.trim() })
  }

  console.log(
    `CoinGecko fallback: ${tokens.length} token(s) to fetch (chains: ${[...chainFilter].sort((a, b) => a - b).join(', ')})\n`,
  )

  let ok = 0
  let miss = 0

  await runPool(tokens, args.concurrency, async (tok) => {
    const job = mirrorJobFromLogoUri(tok.logoURI)
    if (!job) {
      console.warn(`[miss] ${tok.chainId}_${tok.address} — unsupported logoURI`)
      miss += 1
      return
    }
    const r = await downloadMirrorJob({
      outRoot,
      rel: job.rel,
      tryUrls: job.tryUrls,
      force: args.force,
      meta: { chainId: tok.chainId, addressLower: tok.address },
    })
    const dest = tokenLogosPath(outRoot, tok.chainId, tok.address)
    if (r.status === 'written' || r.status === 'skipped' || fs.existsSync(dest)) {
      ok += 1
    } else {
      console.warn(`[miss] ${tok.chainId}_${tok.address} (${r.detail ?? r.status})`)
      miss += 1
    }
  })

  console.log(`\nDone. ok=${ok} miss=${miss}`)
  process.exit(miss > 0 ? 1 : 0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
