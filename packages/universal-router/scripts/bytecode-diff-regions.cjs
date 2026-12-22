#!/usr/bin/env node
const fs = require('fs')
const https = require('https')
const path = require('path')

const ROOT = path.join(__dirname, '..')
require(path.join(ROOT, '../../scripts/load-env-defaults.cjs'))()

const MAINNET_UR = '0x66a9893cc07d91d95644aedd05d03f95e1dba8af'

function resolveRpcUrl() {
  if (process.env.FORK_URL) return process.env.FORK_URL
  const key =
    process.env.INFURA_API_KEY ||
    process.env.INFURA_KEY ||
    process.env.REACT_APP_INFURA_KEY ||
    ''
  if (key) return `https://mainnet.infura.io/v3/${key}`
  return null
}

function fetchCode(rpcUrl, address) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'eth_getCode',
      params: [address, 'latest'],
    })
    const req = https.request(
      rpcUrl,
      { method: 'POST', headers: { 'Content-Type': 'application/json' } },
      (res) => {
        let data = ''
        res.on('data', (c) => {
          data += c
        })
        res.on('end', () => {
          const json = JSON.parse(data)
          if (json.error) reject(new Error(json.error.message))
          else resolve(json.result)
        })
      },
    )
    req.on('error', reject)
    req.end(body)
  })
}

async function main() {
  const rpc = resolveRpcUrl()
  if (!rpc) {
    console.error('Need FORK_URL or INFURA_API_KEY')
    process.exit(1)
  }
  const artPath = path.join(
    ROOT,
    'artifacts/contracts/UniversalRouter.sol/UniversalRouter.json',
  )
  const art = JSON.parse(fs.readFileSync(artPath, 'utf8'))
  const local = (art.deployedBytecode?.object || art.deployedBytecode || '')
    .replace(/^0x/, '')
    .toLowerCase()
  const chain = (await fetchCode(rpc, MAINNET_UR)).replace(/^0x/, '').toLowerCase()

  console.log(`on-chain: ${chain.length / 2} bytes`)
  console.log(`local:    ${local.length / 2} bytes`)
  console.log(`delta:    ${local.length / 2 - chain.length / 2} bytes`)

  const min = Math.min(chain.length, local.length)
  const regions = []
  let start = -1
  for (let i = 0; i < min; i += 2) {
    if (chain.slice(i, i + 2) !== local.slice(i, i + 2)) {
      if (start < 0) start = i / 2
    } else if (start >= 0) {
      regions.push({ start, end: i / 2 - 1, len: i / 2 - start })
      start = -1
    }
  }
  if (start >= 0) {
    regions.push({ start, end: min / 2 - 1, len: min / 2 - start })
  }
  if (local.length > chain.length) {
    regions.push({ start: chain.length / 2, end: local.length / 2 - 1, len: (local.length - chain.length) / 2 })
  }

  console.log('diff regions (unmasked):')
  for (const r of regions) {
    console.log(`  [${r.start}..${r.end}] len=${r.len}`)
    console.log(`    chain: ${chain.slice(r.start * 2, r.start * 2 + 32)}…`)
    console.log(`    local: ${local.slice(r.start * 2, r.start * 2 + 32)}…`)
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
