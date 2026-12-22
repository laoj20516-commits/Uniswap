/**
 * 将 `https://raw.githubusercontent.com/{org}/assets/...` 按与
 * `resolveWebMirrorFilesystemRelativePath` 一致的布局下载到：
 *   `apps/web/public/web/raw.githubusercontent.com/...`
 * 供 `uriToHttpUrls` 优先走 `/web/raw.githubusercontent.com/...` 同源镜像。
 *
 * Uniswap/assets 在 GitHub 上部分目录为 **EIP-55 大小写** 文件夹名；前端 `buildUniswapAssetsMasterLogoUrl`
 * 使用 **小写** hex。脚本会对同一资产尝试多种源 URL，成功后写入 **小写** 镜像路径（与浏览器请求一致）。
 *
 * Run:
 *   node apps/web/scripts/download-public-web-github-mirrors.mjs
 *   node apps/web/scripts/download-public-web-github-mirrors.mjs --force
 *
 * @see packages/utilities/src/format/webMirrorPath.ts
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

import { getAppsWebRoot } from './utils/repoPaths.mjs'

const require = createRequire(import.meta.url)
const { getAddress } = require('ethers/lib/utils')

const INVALID_FILENAME_CHARS = /[*?<>|:"\\]/g

function sanitizeSegment(segment) {
  return segment.replace(INVALID_FILENAME_CHARS, '_')
}

/** 与 `resolveWebMirrorFilesystemRelativePath` 对 https URL 的布局一致（不含 query/hash）。 */
function mirrorRelativePathFromHttps(urlStr) {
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

const FETCH_HEADERS = {
  Accept: 'image/png,image/webp,image/*;q=0.8,*/*;q=0.5',
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
}

async function fetchOnce(url) {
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

async function fetchWithRetries(url, attempts = 3) {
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

/** 对 `0x` 地址生成 [小写, EIP-55] 两种路径段（去重）。 */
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

function uniswapLogoUrls(network, address0x) {
  const base = `https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/${network}/assets`
  const outs = []
  for (const seg of evmAddressPathVariants(address0x)) {
    outs.push(`${base}/${seg}/logo.png`)
  }
  return outs
}

function trustwalletLogoUrls(chainFolder, address0x) {
  const base = `https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/${chainFolder}/assets`
  const outs = []
  for (const seg of evmAddressPathVariants(address0x)) {
    outs.push(`${base}/${seg}/logo.png`)
  }
  return outs
}

/**
 * 每项：`canonicalUrl` 用于计算磁盘路径（须与前端请求一致）；`tryUrls` 为实际 GET 顺序。
 * Solana 等非 0x40 地址只传单 URL。
 */
const ENTRIES = [
  { canonicalUrl: uniswapLogoUrls('ethereum', '0x2260fac5e5542a773aa44fbcfedf7c193bc2c599')[0], tryUrls: uniswapLogoUrls('ethereum', '0x2260fac5e5542a773aa44fbcfedf7c193bc2c599') },
  { canonicalUrl: uniswapLogoUrls('ethereum', '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2')[0], tryUrls: uniswapLogoUrls('ethereum', '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2') },
  { canonicalUrl: uniswapLogoUrls('ethereum', '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48')[0], tryUrls: uniswapLogoUrls('ethereum', '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48') },
  { canonicalUrl: uniswapLogoUrls('ethereum', '0xdac17f958d2ee523a2206206994597c13d831ec7')[0], tryUrls: uniswapLogoUrls('ethereum', '0xdac17f958d2ee523a2206206994597c13d831ec7') },
  { canonicalUrl: uniswapLogoUrls('ethereum', '0x6b175474e89094c44da98b954eedeac495271d0f')[0], tryUrls: uniswapLogoUrls('ethereum', '0x6b175474e89094c44da98b954eedeac495271d0f') },
  { canonicalUrl: uniswapLogoUrls('ethereum', '0x6982508145454ce325ddbe47a25d4ec3d2311933')[0], tryUrls: uniswapLogoUrls('ethereum', '0x6982508145454ce325ddbe47a25d4ec3d2311933') },
  { canonicalUrl: uniswapLogoUrls('ethereum', '0x1f9840a85d5af5bf1d1762f925bdaddc4201f984')[0], tryUrls: uniswapLogoUrls('ethereum', '0x1f9840a85d5af5bf1d1762f925bdaddc4201f984') },
  { canonicalUrl: uniswapLogoUrls('ethereum', '0x514910771af9ca656af840dff83e8264ecf986ca')[0], tryUrls: uniswapLogoUrls('ethereum', '0x514910771af9ca656af840dff83e8264ecf986ca') },
  { canonicalUrl: uniswapLogoUrls('ethereum', '0x7fc66500c84a76ad7e9c93437bfc5ac33e2ddae9')[0], tryUrls: uniswapLogoUrls('ethereum', '0x7fc66500c84a76ad7e9c93437bfc5ac33e2ddae9') },
  { canonicalUrl: uniswapLogoUrls('arbitrum', '0x82af49447d8a07e3bd95bd0d56f35241523fbab1')[0], tryUrls: uniswapLogoUrls('arbitrum', '0x82af49447d8a07e3bd95bd0d56f35241523fbab1') },
  { canonicalUrl: uniswapLogoUrls('arbitrum', '0xaf88d065e77c8cc2239327c5edb3a432268e5831')[0], tryUrls: uniswapLogoUrls('arbitrum', '0xaf88d065e77c8cc2239327c5edb3a432268e5831') },
  { canonicalUrl: uniswapLogoUrls('arbitrum', '0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9')[0], tryUrls: uniswapLogoUrls('arbitrum', '0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9') },
  { canonicalUrl: uniswapLogoUrls('arbitrum', '0x2f2a2543b76a4166549f7aab2e75bef0aefc5b0f')[0], tryUrls: uniswapLogoUrls('arbitrum', '0x2f2a2543b76a4166549f7aab2e75bef0aefc5b0f') },
  { canonicalUrl: uniswapLogoUrls('arbitrum', '0xda10009cbd5d07dd0cecc66161fc93d7c9000da1')[0], tryUrls: uniswapLogoUrls('arbitrum', '0xda10009cbd5d07dd0cecc66161fc93d7c9000da1') },
  { canonicalUrl: uniswapLogoUrls('arbitrum', '0xff970a61a04b1ca14834a43f5de4533ebddb5cc8')[0], tryUrls: uniswapLogoUrls('arbitrum', '0xff970a61a04b1ca14834a43f5de4533ebddb5cc8') },
  { canonicalUrl: uniswapLogoUrls('base', '0x4200000000000000000000000000000000000006')[0], tryUrls: uniswapLogoUrls('base', '0x4200000000000000000000000000000000000006') },
  { canonicalUrl: uniswapLogoUrls('base', '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913')[0], tryUrls: uniswapLogoUrls('base', '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913') },
  { canonicalUrl: uniswapLogoUrls('optimism', '0x4200000000000000000000000000000000000006')[0], tryUrls: uniswapLogoUrls('optimism', '0x4200000000000000000000000000000000000006') },
  { canonicalUrl: uniswapLogoUrls('optimism', '0x94b008aa00579c1307b0ef2c499ad98a8ce58e58')[0], tryUrls: uniswapLogoUrls('optimism', '0x94b008aa00579c1307b0ef2c499ad98a8ce58e58') },
  { canonicalUrl: uniswapLogoUrls('optimism', '0x0b2c639c533813f4aa9d7837caf62653d097ff85')[0], tryUrls: uniswapLogoUrls('optimism', '0x0b2c639c533813f4aa9d7837caf62653d097ff85') },
  { canonicalUrl: uniswapLogoUrls('polygon', '0x0d500b1d8e8ef31e21c99d1db9a6444d3adf1270')[0], tryUrls: uniswapLogoUrls('polygon', '0x0d500b1d8e8ef31e21c99d1db9a6444d3adf1270') },
  { canonicalUrl: uniswapLogoUrls('polygon', '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359')[0], tryUrls: uniswapLogoUrls('polygon', '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359') },
  { canonicalUrl: uniswapLogoUrls('polygon', '0xc2132d05d31c914a87c6611c10748aeb04b58e8f')[0], tryUrls: uniswapLogoUrls('polygon', '0xc2132d05d31c914a87c6611c10748aeb04b58e8f') },
  { canonicalUrl: uniswapLogoUrls('smartchain', '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c')[0], tryUrls: uniswapLogoUrls('smartchain', '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c') },
  { canonicalUrl: uniswapLogoUrls('smartchain', '0x55d398326f99059ff775485246999027b3197955')[0], tryUrls: uniswapLogoUrls('smartchain', '0x55d398326f99059ff775485246999027b3197955') },
  { canonicalUrl: uniswapLogoUrls('smartchain', '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d')[0], tryUrls: uniswapLogoUrls('smartchain', '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d') },
  { canonicalUrl: uniswapLogoUrls('smartchain', '0xe9e7cea3dedca5984780bafc599bd69add087d56')[0], tryUrls: uniswapLogoUrls('smartchain', '0xe9e7cea3dedca5984780bafc599bd69add087d56') },
  { canonicalUrl: uniswapLogoUrls('smartchain', '0x2170ed0880ac9a755fd29b2688956bd959f933f8')[0], tryUrls: uniswapLogoUrls('smartchain', '0x2170ed0880ac9a755fd29b2688956bd959f933f8') },
  { canonicalUrl: uniswapLogoUrls('avalanchec', '0xb31f66aa3c1e785363f0875a1b74e27b85fd66c7')[0], tryUrls: uniswapLogoUrls('avalanchec', '0xb31f66aa3c1e785363f0875a1b74e27b85fd66c7') },
  { canonicalUrl: uniswapLogoUrls('avalanchec', '0xb97ef9ef8734c71904d8002f8b6bc66dd9c48a6e')[0], tryUrls: uniswapLogoUrls('avalanchec', '0xb97ef9ef8734c71904d8002f8b6bc66dd9c48a6e') },
  { canonicalUrl: uniswapLogoUrls('blast', '0x4300000000000000000000000000000000000004')[0], tryUrls: uniswapLogoUrls('blast', '0x4300000000000000000000000000000000000004') },
  { canonicalUrl: uniswapLogoUrls('zora', '0x4200000000000000000000000000000000000006')[0], tryUrls: uniswapLogoUrls('zora', '0x4200000000000000000000000000000000000006') },
  {
    canonicalUrl:
      'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/0xdAC17F958D2ee523a2206206994597C13D831ec7/logo.png',
    tryUrls: trustwalletLogoUrls('ethereum', '0xdAC17F958D2ee523a2206206994597C13D831ec7'),
  },
  {
    canonicalUrl:
      'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48/logo.png',
    tryUrls: trustwalletLogoUrls('ethereum', '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'),
  },
  {
    canonicalUrl:
      'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/smartchain/assets/0x55d398326f99059fF775485246999027B3197955/logo.png',
    tryUrls: trustwalletLogoUrls('smartchain', '0x55d398326f99059fF775485246999027B3197955'),
  },
  {
    canonicalUrl:
      'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/smartchain/assets/0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d/logo.png',
    tryUrls: trustwalletLogoUrls('smartchain', '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d'),
  },
]

async function main() {
  const force = process.argv.includes('--force')
  const appsWeb = getAppsWebRoot()
  const outRoot = path.join(appsWeb, 'public', 'web')

  let ok = 0
  let skip = 0
  let fail = 0

  for (const { canonicalUrl, tryUrls } of ENTRIES) {
    const rel = mirrorRelativePathFromHttps(canonicalUrl)
    if (!rel) {
      console.warn('[skip] bad canonicalUrl', canonicalUrl)
      fail += 1
      continue
    }
    const dest = path.join(outRoot, rel)
    if (!force && fs.existsSync(dest)) {
      skip += 1
      continue
    }

    let got
    for (const url of tryUrls) {
      got = await fetchWithRetries(url, 3)
      if (got.ok) {
        break
      }
    }
    if (!got?.ok) {
      console.warn('[fail]', got?.status ?? 'unknown', canonicalUrl)
      fail += 1
      continue
    }

    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, got.buf)
    console.log('[ok]', rel, '<-', got.url)
    ok += 1
  }

  console.log(`\nDone. wrote=${ok} skipped=${skip} failed=${fail} outRoot=${outRoot}`)
  if (fail > 0) {
    process.exitCode = 1
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
