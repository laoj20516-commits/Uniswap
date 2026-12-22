/**
 * One-shot: download real logos for tokens failing in dev console (no placeholders).
 * Writes `apps/web/public/web/token-logos/{chainId}_{addr}.png` and related mirror paths.
 */
import path from 'node:path'

import { getAppsWebRoot } from './utils/repoPaths.mjs'
import {
  downloadMirrorJob,
  tryUrlsForMirrorRel,
} from './utils/publicWebMirrorDownload.mjs'
import { mirrorRelativePathFromHttps } from './utils/publicWebMirrorDownload.mjs'

const outRoot = path.join(getAppsWebRoot(), 'public', 'web')

/** @type {{ chainId: number, address: string, extraTry?: string[] }[]} */
const TOKENS = [
  { chainId: 1, address: '0xc855e771a7f9cf83ffea371084b6f24c4e0c7493' },
  { chainId: 1, address: '0x1b0a1e33c971e43327371f515351023d483a9880' },
  {
    chainId: 1,
    address: '0xf19304e6bfe0a18d2a0171758aa433921f192897',
    extraTry: [
      'https://s2.coinmarketcap.com/static/img/coins/64x64/39714.png',
      'https://cdn.dexscreener.com/cms/images/GR2R1s84-a02hZG9?width=800&height=800&quality=95&format=auto',
    ],
  },
  {
    chainId: 1,
    address: '0x47f48a6349c2ee6a43156f4d353fd024a802baae',
    extraTry: [
      'https://cdn.dexscreener.com/cms/images/cprV0kiaOKja-wAr?width=800&height=800&quality=95&format=auto',
    ],
  },
  {
    chainId: 1,
    address: '0x6467e7952b94191b4e9adb53df26f1ec79d47d03',
    extraTry: ['https://assets.geckoterminal.com/fak00m2hiryw62pbvq1mlalrpkd1'],
  },
  { chainId: 1, address: '0xf8173a39c56a554837c4c7f104153a005d284d11' },
  { chainId: 1, address: '0xd71b21e4cd96eb9263d9d064001a46dd6972e6cc' },
  { chainId: 1, address: '0x5c3fa1f5dddc102b7f734a92bd5a7c6665bd7279' },
  { chainId: 1, address: '0xf80fc1ce16cbcbd18421e9cd055ca1bb58a9e097' },
  { chainId: 1, address: '0x35a532d376ffd9a705d0bb319532837337a398e7' },
]

const COINGECKO_EITHERWAY = 'https://coin-images.coingecko.com/coins/images/102172671/large/eitherway.jpg'

async function dexScreenerImage(address) {
  try {
    const res = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${address}`, {
      headers: { Accept: 'application/json' },
    })
    if (!res.ok) {
      return null
    }
    const data = await res.json()
    const url = data?.pairs?.[0]?.info?.imageUrl
    return typeof url === 'string' && url.trim() ? url.trim() : null
  } catch {
    return null
  }
}

async function geckoTerminalImage(address) {
  try {
    const res = await fetch(`https://api.geckoterminal.com/api/v2/networks/eth/tokens/${address}`, {
      headers: { Accept: 'application/json' },
    })
    if (!res.ok) {
      return null
    }
    const data = await res.json()
    const url = data?.data?.attributes?.image_url
    return typeof url === 'string' && url.trim() ? url.trim() : null
  } catch {
    return null
  }
}

async function writeTokenLogoPng(chainId, addressLower, tryUrls) {
  const rel = `token-logos/${chainId}_${addressLower}.png`
  const urls = [...new Set([...(tryUrls ?? []), ...tryUrlsForMirrorRel(rel)])]
  const r = await downloadMirrorJob({
    outRoot,
    rel,
    tryUrls: urls,
    force: false,
    meta: { chainId, addressLower },
  })
  return { rel, ...r }
}

async function writeHttpsMirror(httpsUrl) {
  const rel = mirrorRelativePathFromHttps(httpsUrl)
  if (!rel) {
    return { rel: null, status: 'bad-url' }
  }
  const r = await downloadMirrorJob({
    outRoot,
    rel,
    tryUrls: [httpsUrl],
    force: false,
  })
  return { rel, ...r }
}

async function main() {
  let ok = 0
  let miss = 0

  for (const t of TOKENS) {
    const addressLower = t.address.toLowerCase()
    const extra = [...(t.extraTry ?? [])]
    const ds = await dexScreenerImage(addressLower)
    if (ds) {
      extra.push(ds)
    }
    const gt = await geckoTerminalImage(addressLower)
    if (gt) {
      extra.push(gt)
    }

    const r = await writeTokenLogoPng(t.chainId, addressLower, extra)
    if (r.status === 'written' || r.status === 'skipped') {
      ok++
      console.log(`[${r.status}] ${r.rel}${r.from ? ` <- ${r.from}` : ''}`)
    } else {
      miss++
      console.warn(`[miss] ${r.rel} (${r.detail ?? r.status})`)
    }

    for (const mirrorRel of [
      `raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/${t.address}/logo.png`,
      `token-icons.s3.amazonaws.com/${addressLower}.png`,
    ]) {
      const mr = await downloadMirrorJob({
        outRoot,
        rel: mirrorRel,
        tryUrls: tryUrlsForMirrorRel(mirrorRel),
        force: false,
        meta: { chainId: t.chainId, addressLower },
      })
      if (mr.status === 'written') {
        console.log(`  [mirror ok] ${mirrorRel}`)
      }
    }
  }

  const cg = await writeHttpsMirror(COINGECKO_EITHERWAY)
  console.log(`[${cg.status}] ${cg.rel ?? COINGECKO_EITHERWAY}`)

  console.log(`\nDone. ok/skipped=${ok} still-missing=${miss}`)
  if (miss > 0) {
    process.exitCode = 1
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
