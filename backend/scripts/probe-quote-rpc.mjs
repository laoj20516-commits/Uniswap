import fs from 'fs'
import { createRequire } from 'module'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '../..')

function loadEnv(file) {
  if (!fs.existsSync(file)) return
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/)
    if (!m) continue
    if (process.env[m[1]] != null) continue
    let v = m[2]
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1)
    }
    process.env[m[1]] = v
  }
}

loadEnv(path.join(root, '.env.defaults'))
loadEnv(path.join(root, '.env'))
loadEnv(path.join(root, 'backend', '.env'))

const keys = [
  'REACT_APP_LOCAL_ANVIL_FORK',
  'LOCAL_DATA_TIER',
  'QUOTE_USE_SUBGRAPH_FIRST',
  'RPC_URL_1',
  'MAINNET_RPC_URL',
  'ETH_RPC_URL',
  'QUICKNODE_ENDPOINT_NAME',
  'QUICKNODE_TOKEN',
  'JSON_RPC_PROVIDER',
  'ALPHA_ROUTER_TIMEOUT_MS',
  'UNIFIED_ROUTING_QUOTE_PROVIDER',
  'RPC_LOCAL_NODE_EXCLUSIVE',
]
for (const k of keys) {
  console.log(`${k}=${String(process.env[k] || '').slice(0, 120)}`)
}

const require = createRequire(import.meta.url)
const { Interface } = require('@ethersproject/abi')

const STATE = '0x7ffe42c4a5deea5b0fec41c94c136cf115597227'
const QUOTER = '0x52f0e24d1c21c8a0cb1e5a5dd6198556bd9e1203'
const poolId = '0x2480aea56b9b5d691713fc84efe6443eadd888773490ef12aed44655d96a63b1'
const apx = '0x98a878b1cd98131b271883b390f68d2c90674665'
const usdc = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
const [c0, c1] = apx.toLowerCase() < usdc.toLowerCase() ? [apx, usdc] : [usdc, apx]

const sv = new Interface([
  'function getSlot0(bytes32 poolId) view returns (uint160 sqrtPriceX96, int24 tick, uint24 protocolFee, uint24 lpFee)',
])
const q = new Interface([
  'function quoteExactInputSingle(((address currency0,address currency1,uint24 fee,int24 tickSpacing,address hooks) poolKey,bool zeroForOne,uint128 exactAmount,bytes hookData) params) returns (uint256 amountOut, uint256 gasEstimate)',
])

async function rpc(url, method, params) {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  return r.json()
}

async function probe(url) {
  console.log('\n===', url, '===')
  try {
    const bn = await rpc(url, 'eth_blockNumber', [])
    console.log('block', parseInt(bn.result, 16))
    const slot = await rpc(url, 'eth_call', [
      { to: STATE, data: sv.encodeFunctionData('getSlot0', [poolId]) },
      'latest',
    ])
    if (slot.error) console.log('slot err', slot.error)
    else {
      const d = sv.decodeFunctionResult('getSlot0', slot.result)
      console.log('slot ok', { sqrt: d[0].toString(), tick: Number(d[1]) })
    }
    const data = q.encodeFunctionData('quoteExactInputSingle', [
      {
        poolKey: {
          currency0: c0,
          currency1: c1,
          fee: 100,
          tickSpacing: 1,
          hooks: '0x0000000000000000000000000000000000000000',
        },
        zeroForOne: false,
        exactAmount: '100000000',
        hookData: '0x',
      },
    ])
    const qr = await rpc(url, 'eth_call', [{ to: QUOTER, data }, 'latest'])
    if (qr.error) console.log('quoter err', JSON.stringify(qr.error).slice(0, 400))
    else if (qr.result === '0x') console.log('quoter empty')
    else {
      const d = q.decodeFunctionResult('quoteExactInputSingle', qr.result)
      console.log('quoter ok', d[0].toString())
    }
  } catch (e) {
    console.log('fail', e.message)
  }
}

const candidates = [
  process.env.RPC_URL_1,
  process.env.MAINNET_RPC_URL,
  process.env.ETH_RPC_URL,
  process.env.JSON_RPC_PROVIDER,
  'http://127.0.0.1:8545',
  'https://ethereum.publicnode.com',
].filter(Boolean)

for (const u of [...new Set(candidates)]) {
  await probe(u)
}
