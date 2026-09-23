'use strict'

/**
 * Align routing-api Mocha E2E with apps/web Playwright Anvil closed loop:
 * - Prefer REACT_APP_LOCAL_ANVIL_RPC_1 (default http://127.0.0.1:8545)
 * - Gate on GET :18545/ready (prepare finished) — not TCP :8545 alone
 *   @see apps/web/playwright/anvil-e2e-ready-server.mjs
 * - Hardhat fork block from pinned-blocks.local.json → pinned-blocks.json
 *   @see apps/web/src/test-fixtures/chain/README.md
 *
 * Opt out of Anvil preference: E2E_PREFER_LOCAL_ANVIL=0
 */
const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')

function repoRootFromHere() {
  return path.resolve(__dirname, '..', '..', '..', '..')
}

function resolveAnvilRpcUrl() {
  return String(process.env.REACT_APP_LOCAL_ANVIL_RPC_1 || 'http://127.0.0.1:8545').trim()
}

function resolveAnvilReadyUrl() {
  const port = Number(process.env.ANVIL_E2E_READY_PORT || 18545)
  return `http://127.0.0.1:${port}/ready`
}

function httpGetOkSync(url, timeoutMs = 2000) {
  const script = `
const http=require('http');
const u=new URL(${JSON.stringify(url)});
const req=http.get({hostname:u.hostname,port:u.port||80,path:u.pathname+(u.search||''),timeout:${timeoutMs}},res=>{res.resume();process.exit(res.statusCode>=200&&res.statusCode<300?0:1)});
req.on('error',()=>process.exit(1));
req.on('timeout',()=>{req.destroy();process.exit(1)});
`
  const r = spawnSync(process.execPath, ['-e', script], { encoding: 'utf8' })
  return r.status === 0
}

function ethBlockNumberSync(rpcUrl, timeoutMs = 3000) {
  const script = `
const http=require('http');
const u=new URL(${JSON.stringify(rpcUrl)});
const body=JSON.stringify({jsonrpc:'2.0',id:1,method:'eth_blockNumber',params:[]});
const req=http.request({hostname:u.hostname,port:u.port||80,path:u.pathname||'/',method:'POST',headers:{'content-type':'application/json','content-length':Buffer.byteLength(body)},timeout:${timeoutMs}},res=>{let d='';res.on('data',c=>d+=c);res.on('end',()=>{try{const j=JSON.parse(d);const h=j&&j.result;if(typeof h==='string'&&h.startsWith('0x')){process.stdout.write(String(parseInt(h,16)));process.exit(0)}}catch(e){}process.exit(1)})});
req.on('error',()=>process.exit(1));
req.on('timeout',()=>{req.destroy();process.exit(1)});
req.end(body);
`
  const r = spawnSync(process.execPath, ['-e', script], { encoding: 'utf8' })
  if (r.status !== 0) return null
  const n = Number(String(r.stdout || '').trim())
  return Number.isFinite(n) ? n : null
}

function resolvePinnedMainnetForkBlock() {
  const root = repoRootFromHere()
  const fixtureDir = path.join(root, 'apps', 'web', 'src', 'test-fixtures', 'chain')
  const candidates = [
    process.env.ANVIL_PINNED_BLOCKS_JSON,
    path.join(fixtureDir, 'pinned-blocks.local.json'),
    path.join(fixtureDir, 'pinned-blocks.json'),
  ].filter(Boolean)

  for (const p of candidates) {
    try {
      if (!fs.existsSync(p)) continue
      const j = JSON.parse(fs.readFileSync(p, 'utf8'))
      const raw = j && j.mainnet && j.mainnet.forkBlockNumber
      const n = typeof raw === 'string' || typeof raw === 'number' ? Number(raw) : NaN
      if (Number.isFinite(n) && n > 0) return Math.trunc(n)
    } catch {
      /* next */
    }
  }
  return null
}

/**
 * Sync: when Anvil prepare-ready + RPC respond, point ARCHIVE at Anvil and set pin env.
 */
function preferLocalAnvilForE2eHardhatSync() {
  const preferOff =
    process.env.E2E_PREFER_LOCAL_ANVIL === '0' || process.env.E2E_PREFER_LOCAL_ANVIL === 'false'
  const anvilUrl = resolveAnvilRpcUrl()
  const pinnedForkBlock = resolvePinnedMainnetForkBlock()

  if (preferOff) {
    return { usingLocalAnvil: false, anvilUrl, pinnedForkBlock, tip: null }
  }

  const readyUrl = resolveAnvilReadyUrl()
  const ready = httpGetOkSync(readyUrl, 2000)
  if (!ready) {
    return { usingLocalAnvil: false, anvilUrl, pinnedForkBlock, tip: null }
  }

  const tip = ethBlockNumberSync(anvilUrl, 5000)
  if (tip == null) {
    // eslint-disable-next-line no-console
    console.warn(
      `[loadTestEnv] Anvil /ready OK (${readyUrl}) but RPC ${anvilUrl} not responding — keep ARCHIVE_NODE_RPC`,
    )
    return { usingLocalAnvil: false, anvilUrl, pinnedForkBlock, tip: null }
  }

  process.env.ARCHIVE_NODE_RPC = anvilUrl
  if (!process.env.JSON_RPC_PROVIDER || !String(process.env.JSON_RPC_PROVIDER).trim()) {
    process.env.JSON_RPC_PROVIDER = anvilUrl
  }
  process.env.E2E_LOCAL_ANVIL = '1'
  if (pinnedForkBlock != null) {
    process.env.E2E_PINNED_FORK_BLOCK = String(pinnedForkBlock)
  }
  process.env.E2E_ANVIL_TIP = String(tip)

  // eslint-disable-next-line no-console
  console.warn(
    `[loadTestEnv] E2E Hardhat fork → local Anvil ${anvilUrl} (ready=${readyUrl}, tip=${tip}, pin=${pinnedForkBlock ?? 'n/a'})`,
  )

  return { usingLocalAnvil: true, anvilUrl, pinnedForkBlock, tip }
}

/**
 * Choose Hardhat fork block for local Anvil closed loop (Playwright L2):
 * pinned-blocks* first, then tip-10, else quote-derived.
 */
function resolveHardhatForkBlock({ quoteBlock, tip, pinnedForkBlock }) {
  const quoteDerived =
    Number.isFinite(quoteBlock) && quoteBlock > 10 ? Math.trunc(quoteBlock) - 10 : null

  if (pinnedForkBlock != null && Number.isFinite(pinnedForkBlock)) {
    if (tip != null && tip > 0) {
      return Math.min(pinnedForkBlock, tip - 1)
    }
    return pinnedForkBlock
  }

  if (tip != null && tip > 20) {
    return tip - 10
  }

  return quoteDerived
}

module.exports = {
  preferLocalAnvilForE2eHardhatSync,
  resolveHardhatForkBlock,
  resolvePinnedMainnetForkBlock,
  resolveAnvilRpcUrl,
  resolveAnvilReadyUrl,
  ethBlockNumberSync,
  httpGetOkSync,
}
