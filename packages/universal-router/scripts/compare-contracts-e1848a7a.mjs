#!/usr/bin/env node
import fs from 'node:fs'
import https from 'node:https'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.join(__dirname, '..')
const COMMIT = 'e1848a7a33b0b80f92460dacdf9491434351fefe'

function hash(s) {
  return crypto.createHash('sha256').update(s).digest('hex')
}

function normalize(s) {
  return s
    .replace(/\r\n/g, '\n')
    .replaceAll('@laotl5342/v3-core/', '@uniswap/v3-core/')
    .replaceAll('@laotl5342/v2-core/', '@uniswap/v2-core/')
    .replace(/\s+$/gm, '')
    .trim()
}

function walk(dir, prefix = '') {
  const out = []
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${ent.name}` : ent.name
    const full = path.join(dir, ent.name)
    if (ent.isDirectory()) out.push(...walk(full, rel))
    else if (ent.name.endsWith('.sol')) out.push({ rel: prefix ? `${prefix}/${ent.name}` : ent.name, full })
  }
  return out
}

function get(url) {
  return new Promise((resolve, reject) => {
    https
      .get(url, { headers: { 'User-Agent': 'compare-contracts-e1848a7a' } }, (res) => {
        let body = ''
        res.on('data', (c) => {
          body += c
        })
        res.on('end', () => {
          if (res.statusCode !== 200) {
            reject(new Error(`HTTP ${res.statusCode} ${url}`))
            return
          }
          resolve(body)
        })
      })
      .on('error', reject)
  })
}

async function main() {
  const tree = JSON.parse(
    await get(`https://api.github.com/repos/Uniswap/universal-router/git/trees/${COMMIT}?recursive=1`),
  )
  const remote = tree.tree.filter(
    (t) => t.path.startsWith('contracts/') && t.path.endsWith('.sol') && !t.path.includes('/test/'),
  )
  const local = walk(path.join(ROOT, 'contracts'), 'contracts')
  const diffs = []

  for (const l of local) {
    const r = remote.find((x) => x.path === l.rel)
    if (!r) {
      diffs.push({ path: l.rel, kind: 'only-local' })
      continue
    }
    const remoteBody = normalize(
      await get(`https://raw.githubusercontent.com/Uniswap/universal-router/${COMMIT}/${l.rel}`),
    )
    const localBody = normalize(fs.readFileSync(l.full, 'utf8'))
    if (hash(remoteBody) !== hash(localBody)) {
      diffs.push({ path: l.rel, kind: 'content' })
    }
  }

  for (const r of remote) {
    if (!local.find((l) => l.rel === r.path)) {
      diffs.push({ path: r.path, kind: 'only-remote' })
    }
  }

  console.log(`contract diffs vs ${COMMIT}: ${diffs.length}`)
  for (const d of diffs) {
    console.log(`  ${d.kind}: ${d.path}`)
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
