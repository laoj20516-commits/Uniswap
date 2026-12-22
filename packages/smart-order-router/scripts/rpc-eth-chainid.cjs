#!/usr/bin/env node
/**
 * eth_chainId probe for integ shard scripts (supports HTTPS + HTTP(S)_PROXY via undici).
 * Usage: node scripts/rpc-eth-chainid.cjs <rpcUrl>
 * Exit 0 + prints hex chainId on success; exit 1 on failure.
 */
const { createRequire } = require('module')
const path = require('path')

const req = createRequire(path.join(__dirname, '..', 'package.json'))

const proxyUrl =
  process.env.HTTPS_PROXY ||
  process.env.https_proxy ||
  process.env.HTTP_PROXY ||
  process.env.http_proxy ||
  ''
if (proxyUrl) {
  try {
    const { ProxyAgent, setGlobalDispatcher } = req('undici')
    setGlobalDispatcher(new ProxyAgent(proxyUrl))
  } catch {
    /* ignore */
  }
}

const rpcUrl = process.argv[2]
if (!rpcUrl) {
  process.exit(1)
}

;(async () => {
  const { fetch: undiciFetch } = req('undici')
  const r = await undiciFetch(rpcUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] }),
    signal: AbortSignal.timeout(20000),
  })
  const j = await r.json()
  if (!j?.result) process.exit(1)
  process.stdout.write(String(j.result))
  process.exit(0)
})().catch(() => process.exit(1))
