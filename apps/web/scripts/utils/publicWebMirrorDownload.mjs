/**
 * Shared helpers: map dev `/web/...` mirror URLs → `apps/web/public/web/{rel}` and fetch upstream.
 * @see apps/web/scripts/sync-token-logos-from-dev-log.mjs
 * @see packages/utilities/src/format/webMirrorLogPatterns.ts
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

import { loadUtilitiesFormatModule, loadUtilitiesSrcModule } from './loadUtilitiesFormat.mjs'
import { copyMirrorFile, resolveMirrorFallbackCopySource } from './mirrorLogoFallback.mjs'

const TOKEN_LOGOS_OUT = 'token-logos'

const require = createRequire(import.meta.url)
const { getAddress } = require('ethers/lib/utils')

const {
  HTTPS_LOGO_URL_IN_TEXT_RE_LIST,
  TOKEN_ICONS_S3_EVM_MIRROR_REL_RE,
  TOKEN_LOGOS_MIRROR_REL_RE,
  UNISWAP_ASSETS_LOGO_MIRROR_REL_RE,
  WEB_MIRROR_LOG_CAPTURE_RE_LIST,
} = loadUtilitiesFormatModule('webMirrorLogPatterns.ts')

const { CHAIN_ID_TO_ASSET_REPO_NETWORK } = loadUtilitiesSrcModule('environment/uniswapMirrorLogoPaths.ts')

const INVALID_FILENAME_CHARS = /[*?<>|:"\\]/g

export const FETCH_HEADERS = {
  Accept: 'image/png,image/webp,image/*;q=0.8,*/*;q=0.5',
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
}

function sanitizeSegment(segment) {
  return segment.replace(INVALID_FILENAME_CHARS, '_')
}

/** `https://host/path` → `host/path` under `public/web` (no query/hash). */
export function mirrorRelativePathFromHttps(urlStr) {
  const u = new URL(urlStr.trim())
  const pathPart = u.pathname.startsWith('/') ? u.pathname.slice(1) : u.pathname
  const sanitized = pathPart
    .split('/')
    .filter(Boolean)
    .map(sanitizeSegment)
    .join('/')
  const host = sanitizeSegment(u.hostname)
  if (!host || sanitized.split('/').some((s) => s === '..')) {
    return null
  }
  return sanitized ? `${host}/${sanitized}` : host
}

/** `http://localhost:3000/web/foo` or `/web/foo` → `foo` mirror rel (no leading `web/`). */
export function mirrorRelativePathFromWebRequest(urlOrPath) {
  const raw = String(urlOrPath ?? '').trim()
  if (!raw) {
    return null
  }
  try {
    const u = new URL(raw, 'http://localhost')
    const p = u.pathname
    if (p.startsWith('/web/')) {
      const rel = p.slice('/web/'.length)
      return rel && !rel.split('/').some((s) => s === '..') ? rel : null
    }
  } catch {
    // ignore
  }
  if (raw.startsWith('/web/')) {
    const rel = raw.split('?')[0].slice('/web/'.length)
    return rel && !rel.split('/').some((s) => s === '..') ? rel : null
  }
  return null
}

function evmAddressPathVariants(addrHex) {
  const t = addrHex.trim()
  if (!/^0x[a-fA-F0-9]{40}$/.test(t)) {
    return [t]
  }
  const lower = t.toLowerCase()
  let checksummed = lower
  try {
    checksummed = getAddress(lower)
  } catch {
    // ignore
  }
  return checksummed === lower ? [lower] : [lower, checksummed]
}

function uniswapLogoTryUrls(network, address0x) {
  const base = `https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/${network}/assets`
  const outs = []
  for (const seg of evmAddressPathVariants(address0x)) {
    outs.push(`${base}/${seg}/logo.png`)
  }
  if (network !== 'ethereum') {
    for (const seg of evmAddressPathVariants(address0x)) {
      outs.push(
        `https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/${seg}/logo.png`,
      )
    }
  }
  return outs
}

function trustwalletLogoTryUrls(network, address0x) {
  const base = `https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/${network}/assets`
  const outs = []
  for (const seg of evmAddressPathVariants(address0x)) {
    outs.push(`${base}/${seg}/logo.png`)
  }
  return outs
}

function assetRepoNetworkForChainId(chainId) {
  return CHAIN_ID_TO_ASSET_REPO_NETWORK[chainId] ?? 'ethereum'
}

/** Build upstream GET URLs for a mirror rel under `public/web`. */
export function tryUrlsForMirrorRel(rel) {
  const mTokenLogos = rel.match(TOKEN_LOGOS_MIRROR_REL_RE)
  if (mTokenLogos) {
    const chainId = parseInt(mTokenLogos[1], 10)
    const addr = mTokenLogos[2]
    const network = assetRepoNetworkForChainId(chainId)
    const lower = addr.toLowerCase()
    return [
      ...uniswapLogoTryUrls(network, addr),
      ...trustwalletLogoTryUrls(network, addr),
      `https://token-icons.s3.amazonaws.com/${lower}.png`,
    ]
  }
  const mUni = rel.match(UNISWAP_ASSETS_LOGO_MIRROR_REL_RE)
  if (mUni) {
    const network = mUni[1]
    const addr = mUni[2]
    return [
      ...uniswapLogoTryUrls(network, addr),
      ...trustwalletLogoTryUrls(network, addr),
    ]
  }
  const mS3 = rel.match(TOKEN_ICONS_S3_EVM_MIRROR_REL_RE)
  if (mS3) {
    const lower = mS3[1].toLowerCase()
    return [`https://token-icons.s3.amazonaws.com/${lower}.png`]
  }
  if (rel.startsWith('raw.githubusercontent.com/')) {
    return [`https://${rel}`]
  }
  if (rel.startsWith('token-icons.s3.amazonaws.com/')) {
    return [`https://${rel}`]
  }
  if (rel === 'didcmo2jyrnku.cloudfront.net/assets/eth.png') {
    return [
      'https://didcmo2jyrnku.cloudfront.net/assets/eth.png',
      'https://token-icons.s3.amazonaws.com/eth.png',
    ]
  }
  if (rel.startsWith('didcmo2jyrnku.cloudfront.net/')) {
    return [`https://${rel}`]
  }
  if (
    rel.startsWith('assets.coingecko.com/') ||
    rel.startsWith('coin-images.coingecko.com/') ||
    rel.startsWith('static.coingecko.com/') ||
    rel.startsWith('i.seadn.io/') ||
    rel.startsWith('c.neevacdn.net/') ||
    rel.startsWith('openseauserdata.com/') ||
    rel.startsWith('images-currency.meld.io/') ||
    rel.startsWith('images-country.meld.io/') ||
    rel.startsWith('464911102-files.gitbook.io/') ||
    rel.startsWith('ipfs.io/') ||
    rel.startsWith('etherscan.io/') ||
    rel.startsWith('ethereum-optimism.github.io/') ||
    rel.startsWith('dynamic-assets.coinbase.com/') ||
    rel.startsWith('app.uniswap.org/') ||
    rel.startsWith('cryptologos.cc/')
  ) {
    return [`https://${rel}`]
  }
  if (rel.includes('/')) {
    return [`https://${rel}`]
  }
  return []
}

export async function fetchOnce(url) {
  const res = await fetch(url, { redirect: 'follow', headers: FETCH_HEADERS })
  if (!res.ok) {
    return { ok: false, status: res.status, url }
  }
  const buf = Buffer.from(await res.arrayBuffer())
  if (buf.length < 24) {
    return { ok: false, status: 'empty', url }
  }
  return { ok: true, buf, url }
}

export async function fetchWithRetries(url, attempts = 3) {
  let last
  for (let i = 0; i < attempts; i++) {
    try {
      last = await fetchOnce(url)
      if (last.ok) {
        return last
      }
    } catch (e) {
      last = { ok: false, status: e?.cause?.code ?? e?.message ?? 'error', url }
    }
    await new Promise((r) => setTimeout(r, 400 * (i + 1)))
  }
  return last
}

export async function fetchFirstOk(urls) {
  for (const url of urls) {
    const got = await fetchWithRetries(url, 3)
    if (got.ok) {
      return got
    }
  }
  return { ok: false }
}

/**
 * Parse browser console / dev-server log text for `/web/...` and remote logo URLs.
 * @returns {Map<string, { rel: string, tryUrls: string[] }>}
 */
export function collectMirrorJobsFromLogText(text) {
  /** @type {Map<string, { rel: string, tryUrls: string[] }>} */
  const jobs = new Map()

  function addRel(rel) {
    if (!rel) {
      return
    }
    const normalized = rel.replace(/\\/g, '/')
    if (normalized.split('/').some((s) => s === '..')) {
      return
    }
    const existing = jobs.get(normalized)
    const extraTry = tryUrlsForMirrorRel(normalized)
    if (existing) {
      existing.tryUrls = [...new Set([...existing.tryUrls, ...extraTry])]
      return
    }
    jobs.set(normalized, { rel: normalized, tryUrls: extraTry })
  }

  for (const webMirrorRe of WEB_MIRROR_LOG_CAPTURE_RE_LIST) {
    webMirrorRe.lastIndex = 0
    for (const m of text.matchAll(webMirrorRe)) {
      addRel(m[1])
    }
  }

  for (const httpsLogoRe of HTTPS_LOGO_URL_IN_TEXT_RE_LIST) {
    httpsLogoRe.lastIndex = 0
    for (const m of text.matchAll(httpsLogoRe)) {
      const rel = mirrorRelativePathFromHttps(m[0])
      if (rel) {
        addRel(rel)
      }
    }
  }

  return jobs
}

/**
 * When a mirror file exists for `meta.chainId` + `meta.addressLower`, also write
 * `token-logos/{chainId}_{address}.png` (what the UI requests in local-logo mode).
 *
 * @returns {string | null} dest rel if copied
 */
export function maybeCopyMirrorRelToTokenLogos(outRoot, rel, meta, force = false) {
  if (!meta?.chainId || !meta?.addressLower) {
    return null
  }
  if (TOKEN_LOGOS_MIRROR_REL_RE.test(rel)) {
    return null
  }
  const src = path.join(outRoot, rel)
  if (!fs.existsSync(src) || !fs.statSync(src).isFile() || fs.statSync(src).size < 24) {
    return null
  }
  const destRel = `${TOKEN_LOGOS_OUT}/${meta.chainId}_${meta.addressLower}.png`
  const dest = path.join(outRoot, destRel)
  if (!force && fs.existsSync(dest) && fs.statSync(dest).isFile()) {
    return null
  }
  copyMirrorFile(dest, src)
  return destRel
}

/**
 * @param {{ outRoot: string, rel: string, tryUrls: string[], force?: boolean, meta?: { chainId?: number, addressLower?: string } }} opts
 */
export async function downloadMirrorJob({ outRoot, rel, tryUrls, force = false, meta, skipTokenLogosAlias = false }) {
  const dest = path.join(outRoot, rel)
  const tokenLogosMeta = rel.match(TOKEN_LOGOS_MIRROR_REL_RE)
  const resolvedMeta =
    meta ??
    (tokenLogosMeta
      ? {
          chainId: parseInt(tokenLogosMeta[1], 10),
          addressLower: tokenLogosMeta[2].toLowerCase(),
        }
      : undefined)
  if (!force && fs.existsSync(dest) && fs.statSync(dest).isFile()) {
    if (!skipTokenLogosAlias) {
      maybeCopyMirrorRelToTokenLogos(outRoot, rel, resolvedMeta, force)
    }
    return { status: 'skipped', rel, dest }
  }
  const urls = [...new Set(tryUrls.filter(Boolean))]
  if (urls.length === 0) {
    const fallbackOnly = resolveMirrorFallbackCopySource(outRoot, rel, resolvedMeta)
    if (fallbackOnly) {
      copyMirrorFile(dest, fallbackOnly)
      const tokenLogosRel = skipTokenLogosAlias
        ? null
        : maybeCopyMirrorRelToTokenLogos(outRoot, rel, resolvedMeta, force)
      return {
        status: 'written',
        rel,
        dest,
        from: `local:${path.relative(outRoot, fallbackOnly)}`,
        tokenLogosRel,
      }
    }
    return { status: 'no-urls', rel, dest }
  }
  const got = await fetchFirstOk(urls)
  if (!got.ok) {
    const fallbackSrc = resolveMirrorFallbackCopySource(outRoot, rel, resolvedMeta)
    if (fallbackSrc) {
      copyMirrorFile(dest, fallbackSrc)
      const tokenLogosRel = skipTokenLogosAlias
        ? null
        : maybeCopyMirrorRelToTokenLogos(outRoot, rel, resolvedMeta, force)
      return {
        status: 'written',
        rel,
        dest,
        from: `local:${path.relative(outRoot, fallbackSrc)}`,
        tokenLogosRel,
      }
    }
    return { status: 'missing', rel, dest, detail: got.status }
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.writeFileSync(dest, got.buf)
  const tokenLogosRel = skipTokenLogosAlias
    ? null
    : maybeCopyMirrorRelToTokenLogos(outRoot, rel, resolvedMeta, force)
  return { status: 'written', rel, dest, from: got.url, tokenLogosRel }
}
