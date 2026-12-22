#!/usr/bin/env node
/**
 * Sync contracts/ + deploy scripts to mainnet UniversalRouterV2 (0x66a98…).
 * Pin: e1848a7a33b0b80f92460dacdf9491434351fefe (pre–RouteSigner / minHopPriceX36).
 */
import fs from 'node:fs'
import https from 'node:https'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.join(__dirname, '..')
const COMMIT = 'e1848a7a33b0b80f92460dacdf9491434351fefe'
const REPO = 'Uniswap/universal-router'

const SYNC_PREFIXES = ['contracts/', 'script/']
const RETRYABLE_STATUS = new Set([429, 502, 503, 504])
const MAX_HTTP_RETRIES = 5
const RETRY_BASE_MS = 1500

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function hasPinnedLocalContracts() {
  const trackPath = path.join(ROOT, '.ur-sync-track.json')
  if (!fs.existsSync(trackPath)) {
    return false
  }
  try {
    const track = JSON.parse(fs.readFileSync(trackPath, 'utf8'))
    if (track.contractsCommit !== COMMIT) {
      return false
    }
  } catch {
    return false
  }
  return fs.existsSync(path.join(ROOT, 'contracts', 'UniversalRouter.sol'))
}

async function get(url, attempt = 0) {
  return new Promise((resolve, reject) => {
    https
      .get(url, { headers: { 'User-Agent': 'sync-mainnet-deployed-contracts' } }, (res) => {
        let body = ''
        res.on('data', (c) => {
          body += c
        })
        res.on('end', async () => {
          if (res.statusCode === 404) {
            resolve(null)
            return
          }
          if (res.statusCode !== 200) {
            const err = new Error(`HTTP ${res.statusCode} ${url}`)
            if (RETRYABLE_STATUS.has(res.statusCode ?? 0) && attempt < MAX_HTTP_RETRIES) {
              const delayMs = RETRY_BASE_MS * 2 ** attempt
              console.warn(
                `[sync-mainnet-deployed] retry ${attempt + 1}/${MAX_HTTP_RETRIES} after HTTP ${res.statusCode} in ${delayMs}ms`,
              )
              await sleep(delayMs)
              resolve(await get(url, attempt + 1))
              return
            }
            reject(err)
            return
          }
          resolve(body)
        })
      })
      .on('error', async (error) => {
        if (attempt < MAX_HTTP_RETRIES) {
          const delayMs = RETRY_BASE_MS * 2 ** attempt
          console.warn(
            `[sync-mainnet-deployed] retry ${attempt + 1}/${MAX_HTTP_RETRIES} after network error in ${delayMs}ms: ${error.message}`,
          )
          await sleep(delayMs)
          resolve(await get(url, attempt + 1))
          return
        }
        reject(error)
      })
  })
}

function transform(s) {
  return s
    .replaceAll('@uniswap/v3-core/', '@laotl5342/v3-core/')
    .replaceAll('@uniswap/v2-core/', '@laotl5342/v2-core/')
}

async function listRemoteSolFiles() {
  const url = `https://api.github.com/repos/${REPO}/git/trees/${COMMIT}?recursive=1`
  const body = await get(url)
  if (!body) throw new Error(`Failed to list tree at ${COMMIT}`)
  const json = JSON.parse(body)
  return json.tree
    .filter(
      (t) =>
        t.path.endsWith('.sol') &&
        SYNC_PREFIXES.some((p) => t.path.startsWith(p)) &&
        !t.path.includes('deploy-chain.template'),
    )
    .map((t) => t.path)
}

function walkLocalSol(rootDir, prefix) {
  const dir = path.join(ROOT, prefix)
  if (!fs.existsSync(dir)) return []
  const out = []
  function walk(dirPath, relPrefix) {
    for (const ent of fs.readdirSync(dirPath, { withFileTypes: true })) {
      const rel = relPrefix ? `${relPrefix}/${ent.name}` : ent.name
      const p = path.join(dirPath, ent.name)
      if (ent.isDirectory()) walk(p, rel)
      else if (ent.name.endsWith('.sol')) out.push(`${prefix}/${rel}`.replace(/\\/g, '/'))
    }
  }
  walk(dir, '')
  return out
}

async function main() {
  let remote
  try {
    remote = new Set(await listRemoteSolFiles())
  } catch (error) {
    if (hasPinnedLocalContracts()) {
      console.warn(
        `[sync-mainnet-deployed] GitHub unavailable (${error.message}); keeping pinned local contracts @ ${COMMIT.slice(0, 12)}`,
      )
      return
    }
    throw error
  }

  for (const prefix of SYNC_PREFIXES) {
    const localPrefix = prefix.replace(/\/$/, '')
    for (const rel of walkLocalSol(localPrefix, localPrefix)) {
      if (!remote.has(rel)) {
        fs.unlinkSync(path.join(ROOT, rel))
        console.log(`[sync-mainnet-deployed] removed ${rel}`)
      }
    }
  }
  for (const rel of remote) {
    const url = `https://raw.githubusercontent.com/${REPO}/${COMMIT}/${rel}`
    const raw = await get(url)
    if (raw == null) {
      console.warn(`[sync-mainnet-deployed] skip missing ${rel}`)
      continue
    }
    const file = path.join(ROOT, rel)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, transform(raw), 'utf8')
    console.log(`[sync-mainnet-deployed] ${rel}`)
  }
  console.log(`\nDone. Pinned to ${COMMIT.slice(0, 12)} (mainnet UniversalRouterV2).`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
