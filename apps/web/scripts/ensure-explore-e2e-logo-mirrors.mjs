/**
 * Materialize Explore E2E CoinGecko logos that are referenced by connect-rest fixtures
 * but missing under /web — uses CROSS_MIRROR_COPY_FROM_REL when upstream is unreachable.
 *
 * Diary 20260809-144239: cold /api/image-proxy (~7s) blocked the Node event loop and
 * cascaded into Anvil ENS/Multicall HTTP_SLOW (~9s).
 *
 * Run: node apps/web/scripts/ensure-explore-e2e-logo-mirrors.mjs
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { downloadMirrorJob } from './utils/publicWebMirrorDownload.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)))
const repoRoot = path.resolve(root, '../..')

const RELS = [
  'coin-images.coingecko.com/coins/images/33000/large/usdc_normal.png',
  'coin-images.coingecko.com/coins/images/54945/large/quq.jpg',
]

const UPSTREAM = {
  'coin-images.coingecko.com/coins/images/33000/large/usdc_normal.png':
    'https://coin-images.coingecko.com/coins/images/33000/large/usdc_normal.png',
  'coin-images.coingecko.com/coins/images/54945/large/quq.jpg':
    'https://coin-images.coingecko.com/coins/images/54945/large/quq.jpg',
}

const outRoots = [path.join(root, 'public/web'), path.join(repoRoot, 'backend/src/web')]

for (const outRoot of outRoots) {
  for (const rel of RELS) {
    const result = await downloadMirrorJob({
      outRoot,
      rel,
      tryUrls: [UPSTREAM[rel]].filter(Boolean),
      force: false,
    })
    const label = outRoot.includes(`${path.sep}backend${path.sep}`) ? 'backend' : 'web'
    console.log(`[ensure-explore-e2e-logo-mirrors] ${label} ${result.status} ${rel}${result.from ? ` ← ${result.from}` : ''}`)
    if (result.status === 'missing' || result.status === 'no-urls') {
      process.exitCode = 1
    }
  }
}
