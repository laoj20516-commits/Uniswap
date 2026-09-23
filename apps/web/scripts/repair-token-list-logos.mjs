/**
 * Force-repair the 11 historically missing token-list mirror paths (trustwallet testnet + coingecko).
 * Uses the same fallback copy logic as sync (local token-logos / cross-mirror / bundled gecko SVG).
 *
 *   yarn workspace @uniswap/interface sync:repair-token-list-logos
 */
import path from 'node:path'

import { getAppsWebRoot } from './utils/repoPaths.mjs'
import { downloadMirrorJob } from './utils/publicWebMirrorDownload.mjs'
import { mirrorJobFromLogoUri } from './utils/webMirrorPath.mjs'

/** Mirror rels that failed before fallback logic existed (see token-list-logo-sync-manifest). */
const KNOWN_MISSING_RELS = [
  'raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/0xaD6D458402F60fD3Bd25163575031ACDce07538D/logo.png',
  'raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/0xc7AD46e0b8a400Bb3C915120d284AafbA8fc4735/logo.png',
  'raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/0xc778417E063141139Fce010982780140Aa0cD5Ab/logo.png',
  'raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/0xB4FBF271143F4FBf7B91A5ded31805e42b2208d6/logo.png',
  'raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/0x4F96Fe3b7A6Cf9725f59d353F723c1bDb64CA6Aa/logo.png',
  'raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/0xF9bA5210F91D0474bd1e1DcDAeC4C58E359AaD85/logo.png',
  'static.coingecko.com/gecko-new.svg',
  'raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/0xAaF64BFCC32d0F15873a02163e7E500671a4ffcD/logo.png',
  'raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/0xd0A1E359811322d97991E03f863a0C30C2cF029C/logo.png',
  'assets.coingecko.com/coins/images/14465/thumb/cellframe-coingecko.png',
  'coin-images.coingecko.com/coins/images/54680/large/base.png',
]

const META_BY_REL = new Map([
  [
    'raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/0xaD6D458402F60fD3Bd25163575031ACDce07538D/logo.png',
    { chainId: 3, addressLower: '0xad6d458402f60fd3bd25163575031acdce07538d' },
  ],
  [
    'raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/0xc7AD46e0b8a400Bb3C915120d284AafbA8fc4735/logo.png',
    { chainId: 4, addressLower: '0xc7ad46e0b8a400bb3c915120d284aafba8fc4735' },
  ],
  [
    'raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/0xc778417E063141139Fce010982780140Aa0cD5Ab/logo.png',
    { chainId: 4, addressLower: '0xc778417e063141139fce010982780140aa0cd5ab' },
  ],
  [
    'raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/0xB4FBF271143F4FBf7B91A5ded31805e42b2208d6/logo.png',
    { chainId: 5, addressLower: '0xb4fbf271143f4fbf7b91a5ded31805e42b2208d6' },
  ],
  [
    'raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/0x4F96Fe3b7A6Cf9725f59d353F723c1bDb64CA6Aa/logo.png',
    { chainId: 42, addressLower: '0x4f96fe3b7a6cf9725f59d353f723c1bdb64ca6aa' },
  ],
  [
    'raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/0xF9bA5210F91D0474bd1e1DcDAeC4C58E359AaD85/logo.png',
    { chainId: 4, addressLower: '0xf9ba5210f91d0474bd1e1dcdaec4c58e359aad85' },
  ],
  [
    'raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/0xAaF64BFCC32d0F15873a02163e7E500671a4ffcD/logo.png',
    { chainId: 42, addressLower: '0xaaf64bfcc32d0f15873a02163e7e500671a4ffcd' },
  ],
  [
    'raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/0xd0A1E359811322d97991E03f863a0C30C2cF029C/logo.png',
    { chainId: 42, addressLower: '0xd0a1e359811322d97991e03f863a0c30c2cf029c' },
  ],
  [
    'coin-images.coingecko.com/coins/images/54680/large/base.png',
    { chainId: 130, addressLower: '0xbde8a5331e8ac4831cf8ea9e42e229219eafab97' },
  ],
])

async function main() {
  const outRoot = path.join(getAppsWebRoot(), 'public', 'web')
  let ok = 0
  let fail = 0

  for (const rel of KNOWN_MISSING_RELS) {
    const https = `https://${rel}`
    const fromUri = mirrorJobFromLogoUri(https)
    const tryUrls = fromUri?.tryUrls ?? [https]
    const r = await downloadMirrorJob({
      outRoot,
      rel,
      tryUrls,
      force: true,
      meta: META_BY_REL.get(rel),
    })
    if (r.status === 'written' || r.status === 'skipped') {
      ok += 1
      console.log(`[ok] ${rel} ← ${r.from ?? 'existing'}`)
    } else {
      fail += 1
      console.warn(`[fail] ${rel} (${r.detail ?? r.status})`)
    }
  }

  console.log(`\nRepair done. ok=${ok} fail=${fail}`)
  process.exit(fail > 0 ? 1 : 0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
