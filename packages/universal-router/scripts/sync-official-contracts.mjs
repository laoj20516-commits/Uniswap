#!/usr/bin/env node
/**
 * Sync contracts/ from Uniswap/universal-router main (full tree).
 * Rewrites @uniswap/v{2,3}-core imports to @laotl5342/* for this monorepo.
 */
import fs from 'node:fs'
import https from 'node:https'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const BASE =
  'https://api.github.com/repos/Uniswap/universal-router/contents/contracts?ref=main'

/** @type {string[]} */
const TEST_FILES = ['test/foundry-tests/RouteSigner.t.sol']

function get(url) {
  return new Promise((resolve, reject) => {
    https
      .get(
        url,
        {
          headers: { 'User-Agent': 'uniswap-interface-sync-official-contracts' },
        },
        (res) => {
          if (
            res.statusCode &&
            res.statusCode >= 300 &&
            res.statusCode < 400 &&
            res.headers.location
          ) {
            get(res.headers.location).then(resolve, reject)
            return
          }
          let body = ''
          res.on('data', (c) => {
            body += c
          })
          res.on('end', () => {
            if (res.statusCode !== 200) {
              reject(new Error(`HTTP ${res.statusCode} for ${url}`))
              return
            }
            resolve(body)
          })
        },
      )
      .on('error', reject)
  })
}

function getRaw(pathRel) {
  const url = `https://raw.githubusercontent.com/Uniswap/universal-router/main/${pathRel}`
  return get(url)
}

function transform(source) {
  return source
    .replaceAll('@uniswap/v3-core/', '@laotl5342/v3-core/')
    .replaceAll('@uniswap/v2-core/', '@laotl5342/v2-core/')
}

/** @param {string} apiPath - GitHub API path under contracts/ */
async function syncDir(apiPath, destDir) {
  const listing = JSON.parse(await get(apiPath))
  for (const entry of listing) {
    if (entry.type === 'dir') {
      await syncDir(entry.url, path.join(destDir, entry.name))
      continue
    }
    if (entry.type !== 'file' || !entry.name.endsWith('.sol')) continue
    const raw = await getRaw(entry.path)
    const out = transform(raw)
    const dest = path.join(destDir, entry.name)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, out, 'utf8')
    console.log(`[sync-official-contracts] ${entry.path}`)
  }
}

async function main() {
  const contractsDest = path.join(ROOT, 'contracts')
  await syncDir(BASE, contractsDest)
  for (const rel of TEST_FILES) {
    const dest = path.join(ROOT, rel)
    const out = transform(await getRaw(rel))
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, out, 'utf8')
    console.log(`[sync-official-contracts] ${rel}`)
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
