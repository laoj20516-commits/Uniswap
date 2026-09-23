#!/usr/bin/env node
import fs from 'node:fs'
import https from 'node:https'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const CONTRACTS = path.join(__dirname, '..', 'contracts')

const SKIP_DIRS = new Set(['test'])

function walk(dir, acc = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.isDirectory() && SKIP_DIRS.has(ent.name)) continue
    const p = path.join(dir, ent.name)
    if (ent.isDirectory()) walk(p, acc)
    else if (ent.name.endsWith('.sol')) acc.push(p)
  }
  return acc
}

function get(url) {
  return new Promise((resolve, reject) => {
    https
      .get(url, (res) => {
        let body = ''
        res.on('data', (c) => {
          body += c
        })
        res.on('end', () => {
          if (res.statusCode !== 200) reject(new Error(`HTTP ${res.statusCode} ${url}`))
          else resolve(body)
        })
      })
      .on('error', reject)
  })
}

function transform(s) {
  return s
    .replaceAll('@uniswap/v3-core/', '@laotl5342/v3-core/')
    .replaceAll('@uniswap/v2-core/', '@laotl5342/v2-core/')
}

async function main() {
  const files = walk(CONTRACTS)
  for (const file of files) {
    const rel = path.relative(CONTRACTS, file).split(path.sep).join('/')
    const url = `https://raw.githubusercontent.com/Uniswap/universal-router/main/contracts/${rel}`
    const raw = transform(await get(url))
    fs.writeFileSync(file, raw, 'utf8')
    console.log(`[sync-all-official-contracts] contracts/${rel}`)
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
