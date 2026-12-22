/**
 * Seed official Uniswap CloudFront assets under `apps/web/public/web/didcmo2jyrnku.cloudfront.net/`.
 * Copies from local `token-icons.s3.amazonaws.com/eth.png` when present; otherwise tries upstream + S3 fallback.
 *
 * Usage: node apps/web/scripts/sync-cloudfront-official-assets.mjs [--force]
 */
import fs from 'node:fs'
import path from 'node:path'

import { getAppsWebRoot } from './utils/repoPaths.mjs'
import { downloadMirrorJob } from './utils/publicWebMirrorDownload.mjs'

const CLOUDFRONT_ETH_REL = 'didcmo2jyrnku.cloudfront.net/assets/eth.png'
const S3_ETH_REL = 'token-icons.s3.amazonaws.com/eth.png'

function seedFromLocalCopy(outRoot, force) {
  const src = path.join(outRoot, S3_ETH_REL)
  const dest = path.join(outRoot, CLOUDFRONT_ETH_REL)
  if (!fs.existsSync(src)) {
    return false
  }
  if (!force && fs.existsSync(dest)) {
    console.log(`[skip] ${CLOUDFRONT_ETH_REL} (exists)`)
    return true
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.copyFileSync(src, dest)
  console.log(`[ok] ${CLOUDFRONT_ETH_REL} <- local ${S3_ETH_REL}`)
  return true
}

async function main() {
  const force = process.argv.includes('--force')
  const outRoot = path.join(getAppsWebRoot(), 'public', 'web')
  console.log(`Mirror root: ${outRoot}\n`)

  if (seedFromLocalCopy(outRoot, force)) {
    console.log('\nDone (local copy). Hard-refresh after `yarn dev` if already running.')
    return
  }

  const r = await downloadMirrorJob({
    outRoot,
    rel: CLOUDFRONT_ETH_REL,
    tryUrls: [
      'https://didcmo2jyrnku.cloudfront.net/assets/eth.png',
      'https://token-icons.s3.amazonaws.com/eth.png',
    ],
    force,
  })
  if (r.status === 'written') {
    console.log(`[ok] ${CLOUDFRONT_ETH_REL} <- ${r.from}`)
  } else if (r.status === 'skipped') {
    console.log(`[skip] ${CLOUDFRONT_ETH_REL} (exists)`)
  } else {
    console.error(`[miss] ${CLOUDFRONT_ETH_REL} (${r.detail ?? r.status})`)
    process.exitCode = 1
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
