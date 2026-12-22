/**
 * Runtime mirror of `.ur-sync-track.json` (written by sync:mainnet / sync:upstream).
 * Drives swap ABI width: 5 fields (mainnet 0x66a98…) vs 6 fields (UR main + minHopPriceX36).
 *
 * No static `node:fs` import — `commandParser` is also bundled for browser (Extension).
 * Node tests/scripts still read the track file via lazy `require('fs')`.
 */
import path from 'path'
import type { UniversalRouterVersion } from './deploy-addresses.js'

export type UrSyncTrackId = 'mainnet' | 'upstream'

export type UrSyncTrackFile = {
  track: UrSyncTrackId
  updatedAt?: string
  swapFieldCount?: 5 | 6
  contractsCommit?: string
}

type NodeFs = {
  existsSync: (p: string) => boolean
  readFileSync: (p: string, encoding: BufferEncoding) => string
}

function loadNodeFs(): NodeFs | null {
  if (typeof process === 'undefined' || typeof process.versions?.node !== 'string') {
    return null
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- optional Node-only
    return require('fs') as NodeFs
  } catch {
    return null
  }
}

function resolvePackageRoot(fs: NodeFs | null): string {
  if (typeof __dirname !== 'undefined') {
    return path.join(__dirname, '..')
  }
  const fromBackend = path.join(process.cwd(), '..', 'packages', 'universal-router')
  if (fs?.existsSync(path.join(fromBackend, 'package.json'))) {
    return fromBackend
  }
  const fromRoot = path.join(process.cwd(), 'packages', 'universal-router')
  if (fs?.existsSync(path.join(fromRoot, 'package.json'))) {
    return fromRoot
  }
  return fromBackend
}

let cachedTrack: UrSyncTrackFile | null | undefined
let cachedTrackFilePath: string | undefined

function getTrackFilePath(): string {
  if (cachedTrackFilePath === undefined) {
    cachedTrackFilePath = path.join(resolvePackageRoot(loadNodeFs()), '.ur-sync-track.json')
  }
  return cachedTrackFilePath
}

/** Clear cached track (tests only). */
export function resetUrSyncTrackCacheForTests(): void {
  cachedTrack = undefined
  cachedTrackFilePath = undefined
}

export function getUrSyncTrackFilePath(): string {
  return getTrackFilePath()
}

export function readUrSyncTrack(): UrSyncTrackFile | null {
  if (cachedTrack !== undefined) {
    return cachedTrack
  }
  const fs = loadNodeFs()
  if (!fs) {
    cachedTrack = null
    return null
  }
  const trackFile = getTrackFilePath()
  if (!fs.existsSync(trackFile)) {
    cachedTrack = null
    return null
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(trackFile, 'utf8')) as UrSyncTrackFile
    if (parsed?.track === 'mainnet' || parsed?.track === 'upstream') {
      cachedTrack = parsed
      return parsed
    }
  } catch {
    // ignore corrupt file
  }
  cachedTrack = null
  return null
}

/** Swap tuple width implied by track file (defaults to mainnet-safe 5). */
export function swapFieldCountFromTrack(trackOverride?: UrSyncTrackId | null): 5 | 6 {
  const track = trackOverride ?? readUrSyncTrack()?.track ?? 'mainnet'
  return track === 'upstream' ? 6 : 5
}

/**
 * Whether V2/V3 swap commands encode/decode with trailing minHopPriceX36.
 *
 * - `universalRouterVersion` **1.2** or **2.0**: always false (deployed routers including mainnet 0x66a98…).
 * - `universalRouterVersion` **2.2.0**: always true (permissioned UR uses minHopPriceX36 swap tuple).
 * - No version (Forge/Hardhat tests): follows `.ur-sync-track.json` (mainnet → 5, upstream → 6).
 */
export function swapUsesMinHopPriceX36(
  version?: UniversalRouterVersion,
  trackOverride?: UrSyncTrackId | null
): boolean {
  if (version === '1.2' || version === '2.0') {
    return false
  }
  if (version === '2.2.0') {
    return true
  }
  return swapFieldCountFromTrack(trackOverride) === 6
}
