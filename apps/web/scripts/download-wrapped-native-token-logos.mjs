/**
 * Fetches wrapped-native logos — **real URLs only**, no synthetic WebP.
 *
 * 1) **Legacy** `apps/web/public/web/token-logos/{chainId}_{addressKey}.png`
 *    — Uniswap/assets `logo.png` (EIP-55 path segment; `0x` keys lowercased in filename).
 *    Fallbacks when assets 404: L2 `0x4200…0006` PNG copy from Optimism (or CoinGecko WETH/ETH),
 *    Sepolia WETH from mainnet WETH (or CoinGecko), Celo/Monad from TrustWallet `info/logo` then CoinGecko.
 *
 * 2) **S3 mirror** (EVM only) `apps/web/public/web/token-icons.s3.amazonaws.com/{addressLower}.png`
 *    — **`https://token-icons.s3.amazonaws.com/{addressLower}.png`** only (same as production
 *    `buildTokenIconsS3AddressLogoUrl`). Solana row is skipped for S3.
 *
 * Run: node apps/web/scripts/download-wrapped-native-token-logos.mjs
 * Or: yarn workspace @uniswap/interface sync:wrapped-native-token-logos
 *
 * Exits with code 1 if any `TARGETS` row still has no PNG after fallbacks.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const { getAddress } = require('ethers/lib/utils')

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const OUT_DIR = path.join(__dirname, '../public/web/token-logos')
const TOKEN_ICONS_S3_OUT = path.join(__dirname, '../public/web/token-icons.s3.amazonaws.com')
const TOKEN_ICONS_S3_HTTPS_BASE = 'https://token-icons.s3.amazonaws.com'
const BASE =
  'https://raw.githubusercontent.com/Uniswap/assets/master/blockchains'

/** Align with `UNIVERSE_CHAIN_INFO` + `assetRepoNetworkName` (chainInfo.ts). */
const TARGETS = [
  { chainId: 1, network: 'ethereum', address: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2' },
  { chainId: 42161, network: 'arbitrum', address: '0x82af49447d8a07e3bd95bd0d56f35241523fbab1' },
  { chainId: 43114, network: 'avalanchec', address: '0xb31f66aa3c1e785363f0875a1b74e27b85fd66c7' },
  { chainId: 8453, network: 'base', address: '0x4200000000000000000000000000000000000006' },
  { chainId: 81457, network: 'blast', address: '0x4300000000000000000000000000000000000004' },
  { chainId: 56, network: 'smartchain', address: '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c' },
  { chainId: 42220, network: 'celo', address: '0x471ece3750da237f93b8e339c536989b8978a438' },
  { chainId: 10, network: 'optimism', address: '0x4200000000000000000000000000000000000006' },
  { chainId: 137, network: 'polygon', address: '0x0d500b1d8e8ef31e21c99d1db9a6444d3adf1270' },
  { chainId: 1868, network: 'soneium', address: '0x4200000000000000000000000000000000000006' },
  { chainId: 130, network: 'unichain', address: '0x4200000000000000000000000000000000000006' },
  { chainId: 480, network: 'worldcoin', address: '0x4200000000000000000000000000000000000006' },
  { chainId: 324, network: 'zksync', address: '0x5aea5775959fbc2557cc8789bc1bf90a239d9a91' },
  { chainId: 7777777, network: 'zora', address: '0x4200000000000000000000000000000000000006' },
  { chainId: 101, network: 'solana', address: 'So11111111111111111111111111111111111111112' },
  { chainId: 11155111, network: 'ethereum', address: '0xfff9976782d46cc05630d1f6ebab18b2324d6b14' },
  { chainId: 1301, network: 'unichain', address: '0x4200000000000000000000000000000000000006' },
  { chainId: 10143, network: 'monad', address: '0x760afe86e5de5fa0ee542fc7b7b713e1c5425701' },
]

function fileNameFor(chainId, address, ext) {
  const key = address.startsWith('0x') ? address.toLowerCase() : address
  return `${chainId}_${key}.${ext}`
}

function uniswapAssetUrl(network, address, file) {
  const addrPath = address.startsWith('0x') ? getAddress(address) : address
  return `${BASE}/${network}/assets/${addrPath}/${file}`
}

/** CoinGecko / 部分 CDN 对无 User-Agent 或 `HEAD` 会返回 403；与浏览器 GET 行为对齐。 */
const FETCH_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
}

async function fetchBinary(url) {
  const res = await fetch(url, { redirect: 'follow', headers: FETCH_HEADERS })
  if (!res.ok) {
    return { ok: false, url, status: res.status }
  }
  const buf = Buffer.from(await res.arrayBuffer())
  if (buf.length < 32) {
    return { ok: false, url, status: 'empty' }
  }
  return { ok: true, url, buf }
}

/** Try each URL until one returns a non-empty image (TrustWallet / CoinGecko CDN). */
async function fetchFirstOk(urls) {
  for (const url of urls) {
    const r = await fetchBinary(url)
    if (r.ok) {
      return { ok: true, buf: r.buf, url }
    }
  }
  return { ok: false }
}

/** Same as backend `getNativeLogoUrlForChain` CELO / ETH fallbacks — used when Uniswap/assets + TrustWallet miss. */
const COINGECKO_CELO_LOGO =
  'https://assets.coingecko.com/coins/images/11090/large/InjXBNx9_400x400.jpg'
const COINGECKO_ETH_PNG = 'https://assets.coingecko.com/coins/images/279/large/ethereum.png'
const COINGECKO_WETH_PNG = 'https://assets.coingecko.com/coins/images/2518/large/weth.png'

/** Exact production S3 URL → same path under `public/web/token-icons.s3.amazonaws.com/`. */
async function fetchAndWriteTokenIconsS3AddressPngIfEvm(address) {
  if (typeof address !== 'string' || !address.startsWith('0x')) {
    return
  }
  const lower = address.toLowerCase()
  const url = `${TOKEN_ICONS_S3_HTTPS_BASE}/${lower}.png`
  const dest = path.join(TOKEN_ICONS_S3_OUT, `${lower}.png`)
  const r = await fetchBinary(url)
  if (!r.ok) {
    process.stdout.write(`SKIP token-icons.s3…/${lower}.png (${String(r.status)})\n`)
    return
  }
  fs.mkdirSync(TOKEN_ICONS_S3_OUT, { recursive: true })
  fs.writeFileSync(dest, r.buf)
  process.stdout.write(`OK token-icons.s3…/${lower}.png (${r.buf.length}b)\n`)
}

/** Same `0x4200…06` WETH icon on many OP-Stack chains — Uniswap/assets may not list per-chain yet. */
function copyCanonicalL2WethClones() {
  const canonicalPng = path.join(OUT_DIR, '10_0x4200000000000000000000000000000000000006.png')
  if (!fs.existsSync(canonicalPng)) {
    return
  }
  for (const chainId of [1868, 130, 480, 1301]) {
    const destPng = path.join(OUT_DIR, fileNameFor(chainId, '0x4200000000000000000000000000000000000006', 'png'))
    if (!fs.existsSync(destPng)) {
      fs.copyFileSync(canonicalPng, destPng)
      process.stdout.write(`OK ${path.basename(destPng)} (copy L2 WETH from optimism)\n`)
    }
  }
}

/** Sepolia WETH often absent from Uniswap/assets — reuse mainnet WETH art. */
function copySepoliaWethFromMainnet() {
  const srcPng = path.join(OUT_DIR, '1_0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2.png')
  const destPng = path.join(OUT_DIR, fileNameFor(11155111, '0xfff9976782d46cc05630d1f6ebab18b2324d6b14', 'png'))
  if (fs.existsSync(srcPng) && !fs.existsSync(destPng)) {
    fs.copyFileSync(srcPng, destPng)
    process.stdout.write(`OK ${path.basename(destPng)} (copy from mainnet WETH)\n`)
  }
}

/**
 * Celo wrapped + Monad WMON: Uniswap/assets 404 — TrustWallet chain `info/logo`, then CoinGecko CDN.
 */
async function fillCeloAndMonadFromTrustWalletOrCoingecko() {
  const celoPng = path.join(OUT_DIR, fileNameFor(42220, '0x471ece3750da237f93b8e339c536989b8978a438', 'png'))
  if (!fs.existsSync(celoPng)) {
    const r = await fetchFirstOk([
      'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/celo/info/logo.png',
      COINGECKO_CELO_LOGO,
    ])
    if (r.ok) {
      fs.writeFileSync(celoPng, r.buf)
      const src = r.url.includes('trustwallet') ? 'TrustWallet celo' : 'CoinGecko CELO'
      process.stdout.write(`OK ${path.basename(celoPng)} (${src})\n`)
    }
  }

  const monadPng = path.join(OUT_DIR, fileNameFor(10143, '0x760afe86e5de5fa0ee542fc7b7b713e1c5425701', 'png'))
  if (!fs.existsSync(monadPng)) {
    const r = await fetchFirstOk([
      'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/monad/info/logo.png',
      COINGECKO_ETH_PNG,
    ])
    if (r.ok) {
      fs.writeFileSync(monadPng, r.buf)
      const src = r.url.includes('trustwallet') ? 'TrustWallet monad' : 'CoinGecko ETH (Monad fallback)'
      process.stdout.write(`OK ${path.basename(monadPng)} (${src})\n`)
    }
  }
}

/** OP-Stack `0x4200…0006` clones when Optimism canonical file is missing (e.g. clean checkout). */
async function fillL2WethClonesFromCoingeckoIfMissing() {
  const weth = '0x4200000000000000000000000000000000000006'
  for (const chainId of [1868, 130, 480, 1301]) {
    const destPng = path.join(OUT_DIR, fileNameFor(chainId, weth, 'png'))
    if (fs.existsSync(destPng)) {
      continue
    }
    const r = await fetchFirstOk([COINGECKO_WETH_PNG, COINGECKO_ETH_PNG])
    if (!r.ok) {
      continue
    }
    fs.writeFileSync(destPng, r.buf)
    process.stdout.write(`OK ${path.basename(destPng)} (CoinGecko WETH/ETH — no Optimism copy available)\n`)
  }
}

/** Sepolia WETH when mainnet WETH file is absent. */
async function fillSepoliaWethFromCoingeckoIfMissing() {
  const destPng = path.join(
    OUT_DIR,
    fileNameFor(11155111, '0xfff9976782d46cc05630d1f6ebab18b2324d6b14', 'png'),
  )
  if (fs.existsSync(destPng)) {
    return
  }
  const r = await fetchFirstOk([COINGECKO_WETH_PNG, COINGECKO_ETH_PNG])
  if (!r.ok) {
    return
  }
  fs.writeFileSync(destPng, r.buf)
  process.stdout.write(`OK ${path.basename(destPng)} (CoinGecko — no mainnet WETH copy available)\n`)
}

function assertAllWrappedNativePngPresent() {
  const missing = []
  for (const t of TARGETS) {
    const p = path.join(OUT_DIR, fileNameFor(t.chainId, t.address, 'png'))
    if (!fs.existsSync(p)) {
      missing.push(fileNameFor(t.chainId, t.address, 'png'))
    }
  }
  if (missing.length) {
    process.stderr.write(
      `\n[error] Missing wrapped-native PNG after all fallbacks:\n  ${missing.join('\n  ')}\n`,
    )
    process.exit(1)
  }
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true })
  fs.mkdirSync(TOKEN_ICONS_S3_OUT, { recursive: true })
  const ok = []
  const fail = []
  for (const t of TARGETS) {
    const pngName = fileNameFor(t.chainId, t.address, 'png')
    const destPng = path.join(OUT_DIR, pngName)
    const urlPng = uniswapAssetUrl(t.network, t.address, 'logo.png')
    const r = await fetchBinary(urlPng)
    if (!r.ok) {
      fail.push({ name: pngName, url: urlPng, status: r.status })
      continue
    }
    fs.writeFileSync(destPng, r.buf)
    ok.push(pngName)
    process.stdout.write(`OK ${pngName} (${r.buf.length}b)\n`)
  }
  if (fail.length) {
    process.stdout.write('\nUniswap/assets PNG misses (404) — fallbacks next:\n')
    for (const f of fail) {
      process.stdout.write(`  ${f.name} <- ${f.url} (${f.status})\n`)
    }
  }
  copyCanonicalL2WethClones()
  await fillL2WethClonesFromCoingeckoIfMissing()
  copySepoliaWethFromMainnet()
  await fillSepoliaWethFromCoingeckoIfMissing()

  await fillCeloAndMonadFromTrustWalletOrCoingecko()

  const uniqueEvmLower = new Set()
  for (const t of TARGETS) {
    if (typeof t.address === 'string' && t.address.startsWith('0x')) {
      uniqueEvmLower.add(t.address.toLowerCase())
    }
  }
  for (const addrLower of uniqueEvmLower) {
    await fetchAndWriteTokenIconsS3AddressPngIfEvm(addrLower)
  }

  assertAllWrappedNativePngPresent()

  process.stdout.write(
    `\nDone: ${ok.length} PNG from Uniswap/assets; all ${TARGETS.length} wrapped-native targets on disk → ${OUT_DIR}\n` +
      `S3 mirror (exact ${TOKEN_ICONS_S3_HTTPS_BASE}/<addr>.png for EVM): ${TOKEN_ICONS_S3_OUT}\n`,
  )
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
