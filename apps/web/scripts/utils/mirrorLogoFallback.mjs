/**
 * When upstream logoURI hosts 404/403, resolve a local copy under `apps/web/public/web`.
 * Used by `publicWebMirrorDownload.downloadMirrorJob` and token-list sync.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const TRUSTWALLET_ETH_LOGO_RE =
  /^raw\.githubusercontent\.com\/trustwallet\/assets\/master\/blockchains\/ethereum\/assets\/(0x[a-fA-F0-9]{40})\/logo\.png$/i

const UNISWAP_ETH_LOGO_RE =
  /^raw\.githubusercontent\.com\/Uniswap\/assets\/master\/blockchains\/ethereum\/assets\/(0x[a-fA-F0-9]{40})\/logo\.png$/i

const TOKEN_ICONS_S3_EVM_RE = /^token-icons\.s3\.amazonaws\.com\/(0x[a-fA-F0-9]{40})\.png$/i

/** Exact rel → copy from another mirror rel (under same `outRoot`). */
const CROSS_MIRROR_COPY_FROM_REL = new Map([
  [
    'assets.coingecko.com/coins/images/14465/thumb/cellframe-coingecko.png',
    'coin-images.coingecko.com/coins/images/14465/large/cellframe-coingecko.png',
  ],
  [
    'coin-images.coingecko.com/coins/images/54680/large/base.png',
    'token-logos/130_0xbde8a5331e8ac4831cf8ea9e42e229219eafab97.png',
  ],
  // ExploreStats / TokenRankings fixtures (diary 20260809-144239): CoinGecko 33000/54945
  // were missing → /web 302 → /api/image-proxy cold fetch ~7s blocked the backend event loop
  // and cascaded into Anvil ENS/Multicall Slow Requests (~9s). Map to committed local assets.
  [
    'coin-images.coingecko.com/coins/images/33000/large/usdc_normal.png',
    'coin-images.coingecko.com/coins/images/6319/large/usdc.png',
  ],
  [
    'coin-images.coingecko.com/coins/images/54945/large/quq.jpg',
    'coin-images.coingecko.com/coins/images/14796/large/zig.jpg',
  ],
])

const BUNDLED_GECKO_NEW_SVG = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'assets',
  'coingecko-gecko-new.svg',
)

function isReadableFile(abs) {
  try {
    return fs.existsSync(abs) && fs.statSync(abs).isFile() && fs.statSync(abs).size > 0
  } catch {
    return false
  }
}

/**
 * @param {string} outRoot
 * @param {string} rel path under public/web (no leading /web/)
 * @returns {string | null} absolute path to copy from
 */
export function findCrossMirrorCopySource(outRoot, rel) {
  const mapped = CROSS_MIRROR_COPY_FROM_REL.get(rel)
  if (mapped) {
    const abs = path.join(outRoot, mapped)
    if (isReadableFile(abs)) {
      return abs
    }
  }
  if (rel === 'static.coingecko.com/gecko-new.svg' && isReadableFile(BUNDLED_GECKO_NEW_SVG)) {
    return BUNDLED_GECKO_NEW_SVG
  }
  return null
}

/**
 * Deprecated testnet tokens in default list point at trustwallet/ethereum/… but mirrors live as token-logos/{chainId}_{addr}.png.
 *
 * @param {string} outRoot
 * @param {string} addressLower
 * @param {number | undefined} chainIdHint
 */
export function findTokenLogosCopySource(outRoot, addressLower, chainIdHint) {
  const tokenLogosDir = path.join(outRoot, 'token-logos')
  if (!fs.existsSync(tokenLogosDir)) {
    return null
  }
  if (chainIdHint !== undefined && Number.isFinite(chainIdHint)) {
    const exact = path.join(tokenLogosDir, `${chainIdHint}_${addressLower}.png`)
    if (isReadableFile(exact)) {
      return exact
    }
  }
  const suffix = `_${addressLower}.png`
  for (const name of fs.readdirSync(tokenLogosDir)) {
    if (name.toLowerCase().endsWith(suffix) && isReadableFile(path.join(tokenLogosDir, name))) {
      return path.join(tokenLogosDir, name)
    }
  }
  return null
}

/**
 * @param {string} outRoot
 * @param {string} rel
 * @param {{ chainId?: number, addressLower?: string } | undefined} meta
 * @returns {string | null} absolute path to copy bytes from, or null
 */
export function resolveMirrorFallbackCopySource(outRoot, rel, meta) {
  const cross = findCrossMirrorCopySource(outRoot, rel)
  if (cross) {
    return cross
  }

  const tw = rel.match(TRUSTWALLET_ETH_LOGO_RE)
  if (tw) {
    const addr = tw[1].toLowerCase()
    return findTokenLogosCopySource(outRoot, addr, meta?.chainId)
  }

  const uni = rel.match(UNISWAP_ETH_LOGO_RE)
  if (uni) {
    return findTokenLogosCopySource(outRoot, uni[1].toLowerCase(), meta?.chainId ?? 1)
  }

  const s3 = rel.match(TOKEN_ICONS_S3_EVM_RE)
  if (s3) {
    return findTokenLogosCopySource(outRoot, s3[1].toLowerCase(), meta?.chainId ?? 1)
  }

  if (meta?.addressLower) {
    const fromMeta = findTokenLogosCopySource(outRoot, meta.addressLower, meta.chainId)
    if (fromMeta) {
      return fromMeta
    }
  }

  return null
}

/**
 * @param {string} destAbs
 * @param {string} sourceAbs
 */
export function copyMirrorFile(destAbs, sourceAbs) {
  fs.mkdirSync(path.dirname(destAbs), { recursive: true })
  fs.copyFileSync(sourceAbs, destAbs)
}

/**
 * Materialize CROSS_MIRROR_COPY_FROM_REL entries under each outRoot when dest is missing.
 * Playwright E2E: avoid cold /api/image-proxy CoinGecko fetches that stall the backend event loop.
 *
 * @param {string[]} outRoots absolute paths to `apps/web/public/web` and/or `backend/src/web`
 * @returns {{ written: number, skipped: number, missingSource: number }}
 */
export function materializeCrossMirrorCopies(outRoots) {
  let written = 0
  let skipped = 0
  let missingSource = 0
  for (const outRoot of outRoots) {
    if (!outRoot || !fs.existsSync(outRoot)) {
      continue
    }
    for (const [destRel, srcRel] of CROSS_MIRROR_COPY_FROM_REL) {
      const destAbs = path.join(outRoot, destRel)
      if (isReadableFile(destAbs)) {
        skipped += 1
        continue
      }
      const srcAbs = path.join(outRoot, srcRel)
      if (!isReadableFile(srcAbs)) {
        missingSource += 1
        continue
      }
      copyMirrorFile(destAbs, srcAbs)
      written += 1
    }
  }
  return { written, skipped, missingSource }
}
