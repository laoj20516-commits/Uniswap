/**
 * Copy an existing `token-logos/{chainId}_{address}.png` into Uniswap GitHub mirror paths
 * and `token-icons.s3.amazonaws.com/{address}.png` so local-logo mode avoids upstream 404/504.
 */
import fs from 'node:fs'
import path from 'node:path'

import { loadUtilitiesSrcModule } from './loadUtilitiesFormat.mjs'
import { copyMirrorFile } from './mirrorLogoFallback.mjs'

const { CHAIN_ID_TO_ASSET_REPO_NETWORK, getUniswapMirrorLogoWebPathCandidates } =
  loadUtilitiesSrcModule('environment/uniswapMirrorLogoPaths.ts')

const WEB_PREFIX = '/web/'

function isReadableFile(abs) {
  try {
    return fs.existsSync(abs) && fs.statSync(abs).isFile() && fs.statSync(abs).size > 24
  } catch {
    return false
  }
}

/**
 * @param {string} outRoot `apps/web/public/web`
 * @param {number} chainId
 * @param {string} addressLower
 * @param {boolean} force
 * @returns {{ githubWritten: number, s3Written: number }}
 */
export function propagateTokenLogosFileToMirrors(outRoot, chainId, addressLower, force = false) {
  const src = path.join(outRoot, 'token-logos', `${chainId}_${addressLower}.png`)
  if (!isReadableFile(src)) {
    return { githubWritten: 0, s3Written: 0 }
  }
  if (!CHAIN_ID_TO_ASSET_REPO_NETWORK[chainId]) {
    return { githubWritten: 0, s3Written: 0 }
  }

  let githubWritten = 0
  let s3Written = 0

  const s3Dest = path.join(outRoot, 'token-icons.s3.amazonaws.com', `${addressLower}.png`)
  if (force || !isReadableFile(s3Dest)) {
    copyMirrorFile(s3Dest, src)
    s3Written += 1
  }

  const webPaths = getUniswapMirrorLogoWebPathCandidates(chainId, `0x${addressLower.replace(/^0x/, '')}`)
  const seen = new Set()
  for (const webPath of webPaths) {
    const rel = webPath.startsWith(WEB_PREFIX) ? webPath.slice(WEB_PREFIX.length) : webPath
    if (!rel || seen.has(rel)) {
      continue
    }
    seen.add(rel)
    const dest = path.join(outRoot, rel)
    if (!force && isReadableFile(dest)) {
      continue
    }
    copyMirrorFile(dest, src)
    githubWritten += 1
  }

  return { githubWritten, s3Written }
}

/**
 * Walk `token-logos/*.png` and propagate to mirror paths.
 *
 * @param {string} outRoot
 * @param {{ force?: boolean, chains?: Set<number> | null }} opts
 */
export function propagateAllTokenLogosToMirrors(outRoot, { force = false, chains = null } = {}) {
  const dir = path.join(outRoot, 'token-logos')
  if (!fs.existsSync(dir)) {
    return { files: 0, githubWritten: 0, s3Written: 0 }
  }
  let files = 0
  let githubWritten = 0
  let s3Written = 0
  const re = /^(\d+)_(0x[a-f0-9]{40})\.png$/i
  for (const name of fs.readdirSync(dir)) {
    const m = name.match(re)
    if (!m) {
      continue
    }
    const chainId = parseInt(m[1], 10)
    const addressLower = m[2].toLowerCase()
    if (chains && !chains.has(chainId)) {
      continue
    }
    files += 1
    const r = propagateTokenLogosFileToMirrors(outRoot, chainId, addressLower, force)
    githubWritten += r.githubWritten
    s3Written += r.s3Written
  }
  return { files, githubWritten, s3Written }
}
