#!/usr/bin/env node
/** Quick diff helper for verify:mainnet-bytecode investigations. */
const fs = require('fs')
const path = require('path')
require(path.join(__dirname, '../../../scripts/load-env-defaults.cjs'))()

const ART = path.join(__dirname, '../artifacts/contracts/UniversalRouter.sol/UniversalRouter.json')
const ADDR = '0x66a9893cc07d91d95644aedd05d03f95e1dba8af'

function norm(h) {
  return (h.startsWith('0x') ? h.slice(2) : h).toLowerCase()
}

async function main() {
  const key = process.env.INFURA_API_KEY || process.env.INFURA_KEY || ''
  const rpc = process.env.FORK_URL || `https://mainnet.infura.io/v3/${key}`
  const res = await fetch(rpc, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getCode', params: [ADDR, 'latest'] }),
  })
  const chain = norm((await res.json()).result)
  const local = norm(JSON.parse(fs.readFileSync(ART, 'utf8')).deployedBytecode)
  console.log('lengths (bytes):', chain.length / 2, local.length / 2)
  const off = 59
  const i = off * 2
  console.log(`byte ${off} chain:`, chain.slice(i, i + 8))
  console.log(`byte ${off} local:`, local.slice(i, i + 8))
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
