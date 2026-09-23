/**
 * Tracks whether packages/universal-router is on the mainnet deploy pin or UR upstream workspace line.
 * Written by sync:mainnet / sync:upstream; read by compile, verify, and repo-root sync:libs guard.
 */
const fs = require('fs')
const path = require('path')

const PACKAGE_ROOT = path.join(__dirname, '..')
const TRACK_FILE = path.join(PACKAGE_ROOT, '.ur-sync-track.json')

/** @typedef {'mainnet' | 'upstream'} UrSyncTrackId */

/** @type {Record<UrSyncTrackId, { label: string; contracts: string; libs: string; swapEncoding: string }>} */
const TRACK_META = {
  mainnet: {
    label: 'mainnet UniversalRouterV2 (0x66a98…)',
    contracts: 'Uniswap/universal-router @ e1848a7a (pre–RouteSigner / minHopPriceX36)',
    libs: 'sync:mainnet-libs pins + packages/v4-periphery → lib/v4-periphery (IV4Router / Hardhat)',
    swapEncoding: '5-field swap ABI; planner version 2.0',
  },
  upstream: {
    label: 'Uniswap/universal-router main + workspace lib/',
    contracts: 'Uniswap/universal-router main (yarn sync:official-contracts)',
    libs: 'Monorepo packages/* (yarn sync:libs)',
    swapEncoding: '6-field minHopPriceX36 after v2.1.1; RouteSigner in contracts',
  },
}

/**
 * @returns {{ track: UrSyncTrackId, updatedAt: string, contractsCommit?: string } | null}
 */
function readTrack() {
  if (!fs.existsSync(TRACK_FILE)) {
    return null
  }
  try {
    return JSON.parse(fs.readFileSync(TRACK_FILE, 'utf8'))
  } catch {
    return null
  }
}

/**
 * @param {UrSyncTrackId} track
 * @param {{ contractsCommit?: string }} [extra]
 */
function writeTrack(track, extra = {}) {
  const meta = TRACK_META[track]
  const swapFieldCount = track === 'upstream' ? 6 : 5
  const payload = {
    track,
    updatedAt: new Date().toISOString(),
    contracts: meta.contracts,
    libs: meta.libs,
    swapEncoding: meta.swapEncoding,
    swapFieldCount,
    ...extra,
  }
  fs.writeFileSync(TRACK_FILE, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
  console.log(`[ur-sync-track] track=${track} (${meta.label})`)
}

/**
 * @param {UrSyncTrackId} required
 * @param {{ strict?: boolean, autoSync?: boolean }} [opts]
 */
function ensureTrack(required, opts = {}) {
  const { strict = false, autoSync = false } = opts
  let current = readTrack()

  if (!current && required === 'mainnet' && autoSync) {
    console.log('[ur-sync-track] no track file; running sync:mainnet…')
    const { spawnSync } = require('node:child_process')
    const r = spawnSync('node', [path.join(__dirname, 'run-sync-mainnet.mjs')], {
      cwd: PACKAGE_ROOT,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    })
    if (r.status !== 0) {
      process.exit(r.status ?? 1)
    }
    current = readTrack()
  }

  if (!current) {
    const msg =
      `Missing ${path.relative(PACKAGE_ROOT, TRACK_FILE)}. Run: yarn workspace @laotl5342/universal-router sync:mainnet`
    if (strict) {
      console.error(msg)
      process.exit(1)
    }
    console.warn(`[ur-sync-track] warn: ${msg}`)
    return
  }

  if (current.track !== required) {
    const msg = [
      `Sync track mismatch: have "${current.track}", need "${required}".`,
      required === 'mainnet'
        ? [
            '  Restore + verify in one step:',
            '    yarn workspace @laotl5342/universal-router check:ur-mainnet:restore',
            '  Or from repo root: yarn g:check:ur-mainnet',
            '  Manual: yarn workspace @laotl5342/universal-router sync:mainnet && yarn compile && yarn verify:mainnet-bytecode',
          ].join('\n')
        : '  Upstream line: yarn workspace @laotl5342/universal-router sync:upstream',
      current.track === 'mainnet'
        ? '  Do NOT run yarn sync:libs (overwrites lib/ with workspace copies).'
        : '  Note: restore switches contracts/lib off UR main — re-run sync:upstream afterward if you still need 6-field / RouteSigner.',
    ]
      .filter(Boolean)
      .join('\n')
    if (strict) {
      console.error(msg)
      process.exit(1)
    }
    console.warn(`[ur-sync-track] warn:\n${msg}`)
  }
}

module.exports = {
  TRACK_FILE,
  TRACK_META,
  readTrack,
  writeTrack,
  ensureTrack,
}
