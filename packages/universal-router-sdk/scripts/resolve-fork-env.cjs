#!/usr/bin/env node
/**
 * Load monorepo env and resolve FORK_URL for Hardhat / getUniswapPools.
 *
 * Prefer Node-reachable archive RPCs (ETH_RPC_URL / MAINNET_RPC_URL / Infura)
 * over ANVIL_FORK_URL (often anvil.exe-oriented / different TLS path).
 */
const path = require('path')
const { loadRepoEnvLayered } = require('../../../scripts/load-repo-env-layered.cjs')

loadRepoEnvLayered(path.join(__dirname, '..'))

function firstNonEmpty(...candidates) {
  for (const raw of candidates) {
    const u = String(raw || '').trim()
    if (u) return u
  }
  return ''
}

function quickNodeMainnetUrl() {
  const name = process.env.QUICKNODE_ENDPOINT_NAME || process.env.REACT_APP_QUICKNODE_ENDPOINT_NAME
  const token = process.env.QUICKNODE_ENDPOINT_TOKEN || process.env.REACT_APP_QUICKNODE_ENDPOINT_TOKEN
  if (name && token) return `https://${name}.quiknode.pro/${token}`
  return process.env.QUICKNODE_MAINNET_RPC_URL || process.env.QUICKNODE_RPC_URL || ''
}

function collectCandidates() {
  const infuraKey =
    process.env.INFURA_API_KEY || process.env.INFURA_KEY || process.env.REACT_APP_INFURA_KEY || ''
  const urls = [
    process.env.FORK_URL,
    process.env.ETH_RPC_URL,
    process.env.MAINNET_RPC_URL,
    process.env.RPC_URL_1,
    process.env.REACT_APP_RPC_URL_1,
    process.env.REACT_APP_MAINNET_RPC_URL,
    quickNodeMainnetUrl(),
    infuraKey ? `https://mainnet.infura.io/v3/${infuraKey}` : '',
    // anvil-oriented last — may be unreachable from Node even when anvil.exe works
    process.env.ANVIL_FORK_URL,
  ]
  const seen = new Set()
  const out = []
  for (const raw of urls) {
    const u = String(raw || '').trim()
    if (!u || seen.has(u)) continue
    seen.add(u)
    out.push(u)
  }
  return out
}

function installOutboundProxyDispatcher() {
  const proxyUrl =
    process.env.HTTPS_PROXY ||
    process.env.https_proxy ||
    process.env.HTTP_PROXY ||
    process.env.http_proxy ||
    ''
  if (!proxyUrl) return
  try {
    const { ProxyAgent, setGlobalDispatcher } = require('undici')
    setGlobalDispatcher(new ProxyAgent(proxyUrl))
  } catch {
    // optional
  }
}

const UR_SDK_FORK_BLOCK = 16075500

async function probeArchiveRpc(url, blockNumber) {
  const blockHex = `0x${blockNumber.toString(16)}`
  const address = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
  try {
    const ac = new AbortController()
    const timer = setTimeout(() => ac.abort(), 20_000)
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'eth_getBalance',
        params: [address, blockHex],
      }),
      signal: ac.signal,
    })
    clearTimeout(timer)
    if (!res.ok) return false
    const body = await res.json()
    return typeof body?.result === 'string' && body.result.startsWith('0x')
  } catch {
    return false
  }
}

/**
 * Sync bootstrap for hardhat.config.ts: pick first configured candidate.
 * Prefer probing via resolveForkUrlAsync() from the test runner when possible.
 */
function resolveForkUrlSync() {
  if (process.env.FORK_URL && String(process.env.FORK_URL).trim()) {
    return String(process.env.FORK_URL).trim()
  }
  return firstNonEmpty(...collectCandidates().filter((u) => u !== process.env.ANVIL_FORK_URL), process.env.ANVIL_FORK_URL)
}

async function resolveForkUrlAsync(blockNumber = UR_SDK_FORK_BLOCK) {
  installOutboundProxyDispatcher()
  const candidates = collectCandidates()
  for (const url of candidates) {
    if (await probeArchiveRpc(url, blockNumber)) {
      return url
    }
  }
  return ''
}

// When required from hardhat.config, set FORK_URL synchronously if unset.
if (!process.env.FORK_URL) {
  const sync = resolveForkUrlSync()
  if (sync) process.env.FORK_URL = sync
}

module.exports = {
  collectCandidates,
  resolveForkUrlSync,
  resolveForkUrlAsync,
  installOutboundProxyDispatcher,
  UR_SDK_FORK_BLOCK,
}
