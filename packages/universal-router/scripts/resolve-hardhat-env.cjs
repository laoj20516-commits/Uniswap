#!/usr/bin/env node
/**
 * Align Hardhat/Forge fork env with monorepo layered env + archive RPC selection.
 *
 * Root cause of Alchemy 403: `.env.defaults` MAINNET_RPC_URL pointed at an Alchemy app
 * without ETH_MAINNET enabled, while `load-env-defaults.cjs` never applied `.env.local`
 * (where Infura archive + HTTP_PROXY live).
 *
 * Production path:
 * 1. Load `.env.defaults` → `.env` → `.env.local` (shell wins)
 * 2. Install undici ProxyAgent as global dispatcher when HTTP(S)_PROXY is set
 * 3. Probe candidates with eth_getBalance @ fork block (archive), pick first that works
 * 4. Set FORK_URL for Hardhat forking + resetFork
 */
const path = require('path')
const { loadRepoEnvLayered } = require('../../../scripts/load-repo-env-layered.cjs')

const PACKAGE_ROOT = path.resolve(__dirname, '..')

/** Universal Router Hardhat / Forge pin (see scripts/ur-fork-block.cjs + pinned-blocks.json). */
const { UR_MAINNET_FORK_BLOCK } = require('./ur-fork-block.cjs')
const UR_FORK_BLOCK = UR_MAINNET_FORK_BLOCK

function resolveInfuraKey() {
  return (
    process.env.INFURA_API_KEY ||
    process.env.INFURA_KEY ||
    process.env.REACT_APP_INFURA_KEY ||
    ''
  )
}

function resolveProxyUrl() {
  return (
    process.env.HTTPS_PROXY ||
    process.env.https_proxy ||
    process.env.HTTP_PROXY ||
    process.env.http_proxy ||
    ''
  )
}

function maskRpcUrl(url) {
  return String(url)
    .replace(/\/v[23]\/[^/?#]+/gi, '/v*/***')
    .replace(/quiknode\.pro\/[^/?#]+/gi, 'quiknode.pro/***')
    .replace(/core\.chainstack\.com\/[^/?#]+/gi, 'core.chainstack.com/***')
}

function quickNodeMainnetUrl() {
  const name = process.env.QUICKNODE_ENDPOINT_NAME || process.env.REACT_APP_QUICKNODE_ENDPOINT_NAME
  const token = process.env.QUICKNODE_ENDPOINT_TOKEN || process.env.REACT_APP_QUICKNODE_ENDPOINT_TOKEN
  if (name && token) return `https://${name}.quiknode.pro/${token}`
  return process.env.QUICKNODE_MAINNET_RPC_URL || process.env.QUICKNODE_RPC_URL || ''
}

/** Candidate archive RPCs — explicit fork URL first, then non-Infura env, Infura last (fork resets 429 easily). */
function collectMainnetForkCandidates() {
  const key = resolveInfuraKey()
  const urls = [
    process.env.FORK_URL,
    process.env.ANVIL_FORK_URL,
    process.env.ETH_RPC_URL,
    process.env.MAINNET_RPC_URL,
    process.env.RPC_URL_1,
    process.env.REACT_APP_RPC_URL_1,
    process.env.REACT_APP_MAINNET_RPC_URL,
    process.env.CHAINSTACK_ETHEREUM_RPC_URL,
    process.env.GRAPH_NODE_MAINNET_RPC_URL,
    process.env.REACT_APP_ALCHEMY_ETHEREUM_RPC,
    quickNodeMainnetUrl(),
    // Infura last: hardhat_reset / archive bursts hit 429 on free-tier keys in CI.
    key ? `https://mainnet.infura.io/v3/${key}` : '',
  ]
  const seen = new Set()
  const out = []
  const infura = []
  for (const raw of urls) {
    const u = String(raw || '').trim()
    if (!u || seen.has(u)) continue
    seen.add(u)
    if (/infura\.io/i.test(u)) {
      infura.push(u)
    } else {
      out.push(u)
    }
  }
  return out.concat(infura)
}

function installOutboundProxyDispatcher() {
  const proxyUrl = resolveProxyUrl()
  if (!proxyUrl) return null
  // Forge / anvil (reqwest) read HTTP(S)_PROXY; Node Hardhat uses undici ProxyAgent.
  if (!process.env.HTTP_PROXY && !process.env.http_proxy) {
    process.env.HTTP_PROXY = proxyUrl
  }
  if (!process.env.HTTPS_PROXY && !process.env.https_proxy) {
    process.env.HTTPS_PROXY = proxyUrl
  }
  try {
    const { ProxyAgent, setGlobalDispatcher } = require('undici')
    const agent = new ProxyAgent(proxyUrl)
    setGlobalDispatcher(agent)
    return proxyUrl
  } catch (err) {
    process.stderr.write(
      `[resolve-hardhat-env] undici ProxyAgent unavailable (${err.message}); Hardhat may fail without direct RPC access\n`,
    )
    return proxyUrl
  }
}

const TRANSIENT_RPC_RE =
  /429|Too Many Requests|rate.?limit|ECONNRESET|ETIMEDOUT|ECONNREFUSED|ENOTFOUND|UND_ERR_|AbortError|fetch failed|socket hang up|EPIPE/i

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Archive probe: eth_getBalance at the pinned fork block must succeed (header-only RPCs fail Hardhat genesis).
 * Retries on proxy/TLS blips (common with local HTTP_PROXY → Infura).
 * @returns {Promise<{ ok: boolean, detail: string }>}
 */
async function probeArchiveRpc(url, blockNumber, { attempts = 3 } = {}) {
  const blockHex = `0x${blockNumber.toString(16)}`
  // USDC — present on mainnet; balance call at historical block requires archive.
  const address = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
  let lastDetail = 'unknown'
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const ac = new AbortController()
      const timer = setTimeout(() => ac.abort(), 25_000)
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
      if (!res.ok) {
        const text = await res.text().catch(() => '')
        lastDetail = `HTTP ${res.status} ${text.slice(0, 160)}`
        if (TRANSIENT_RPC_RE.test(lastDetail) && attempt < attempts) {
          await sleep(400 * attempt)
          continue
        }
        return { ok: false, detail: lastDetail }
      }
      const body = await res.json()
      if (body?.error) {
        lastDetail = body.error.message || JSON.stringify(body.error)
        if (TRANSIENT_RPC_RE.test(lastDetail) && attempt < attempts) {
          await sleep(400 * attempt)
          continue
        }
        return { ok: false, detail: lastDetail }
      }
      if (typeof body?.result === 'string' && body.result.startsWith('0x')) {
        return { ok: true, detail: 'archive ok' }
      }
      return { ok: false, detail: 'empty result' }
    } catch (err) {
      lastDetail = err.cause?.code || err.code || err.name || err.message
      if (TRANSIENT_RPC_RE.test(String(lastDetail)) && attempt < attempts) {
        await sleep(400 * attempt)
        continue
      }
      return { ok: false, detail: lastDetail }
    }
  }
  return { ok: false, detail: lastDetail }
}

async function selectWorkingForkUrl(blockNumber = UR_FORK_BLOCK) {
  const candidates = collectMainnetForkCandidates()
  if (candidates.length === 0) {
    return { url: '', failures: ['no MAINNET_RPC_URL / FORK_URL / Infura key configured'] }
  }
  const failures = []
  for (let i = 0; i < candidates.length; i++) {
    const url = candidates[i]
    const result = await probeArchiveRpc(url, blockNumber)
    if (result.ok) {
      return { url, failures }
    }
    failures.push(`${maskRpcUrl(url)} → ${result.detail}`)
    // Primary RPC (FORK_URL / MAINNET_RPC_URL) hit transient proxy/rate-limit — Hardhat retries later.
    if (i === 0 && TRANSIENT_RPC_RE.test(result.detail)) {
      process.stderr.write(
        `[resolve-hardhat-env] primary RPC transient (${result.detail}); continuing with ${maskRpcUrl(url)}\n`,
      )
      return { url, failures }
    }
  }
  return { url: '', failures }
}

function resolveMainnetRpcUrl() {
  return process.env.FORK_URL || collectMainnetForkCandidates()[0] || ''
}

/**
 * Sync entry used by hardhat.config.cjs and run-hardhat-tests.cjs.
 * Probes archive RPCs when FORK_URL is unset or fails; sets process.env.FORK_URL.
 */
function loadPackageEnv() {
  try {
    require('dotenv').config({ path: path.join(PACKAGE_ROOT, '.env'), override: false })
  } catch {
    // optional packages/universal-router/.env
  }
}

function applyHardhatEnv(options = {}) {
  const blockNumber = options.blockNumber ?? UR_FORK_BLOCK
  loadRepoEnvLayered(PACKAGE_ROOT)
  // Package FORK_URL / INFURA_API_KEY (does not override repo .env.local / shell).
  loadPackageEnv()

  const key = resolveInfuraKey()
  if (key && !process.env.INFURA_API_KEY) {
    process.env.INFURA_API_KEY = key
  }

  // foundry.toml [etherscan] uses ${ETHERSCAN_API_KEY}; repo defaults ship REACT_APP_*.
  if (!process.env.ETHERSCAN_API_KEY) {
    const etherscanKey =
      process.env.REACT_APP_ETHERSCAN_API_KEY || process.env.ETHERSCAN_KEY || ''
    if (etherscanKey) process.env.ETHERSCAN_API_KEY = etherscanKey
  }

  const proxyUrl = installOutboundProxyDispatcher()
  if (proxyUrl) {
    process.stdout.write(`[resolve-hardhat-env] outbound proxy ${maskRpcUrl(proxyUrl)}\n`)
  }

  // Prefer already-validated FORK_URL (e.g. hardhat child after parent probe).
  // Still require a concrete FORK_URL so forge/anvil never hit Infura with an empty env.
  const skipProbe = process.env.UR_FORK_SKIP_PROBE === '1'
  if (skipProbe) {
    const forkUrl = process.env.FORK_URL || resolveMainnetRpcUrl()
    if (!forkUrl) {
      throw new Error(
        '[resolve-hardhat-env] UR_FORK_SKIP_PROBE=1 but FORK_URL / MAINNET_RPC_URL is empty. ' +
          'Run without UR_FORK_SKIP_PROBE or set FORK_URL to a working archive RPC.',
      )
    }
    process.env.FORK_URL = forkUrl
    return { infuraKey: key, forkUrl, proxyUrl }
  }

  const { spawnSync } = require('child_process')
  const probeScript = path.join(__dirname, 'probe-fork-rpc.cjs')
  const probe = spawnSync(process.execPath, [probeScript, String(blockNumber)], {
    cwd: PACKAGE_ROOT,
    env: process.env,
    encoding: 'utf8',
    timeout: 180_000,
  })
  if (probe.error) {
    throw new Error(`[resolve-hardhat-env] fork probe failed to start: ${probe.error.message}`)
  }
  const out = (probe.stdout || '').trim()
  const errOut = (probe.stderr || '').trim()
  if (probe.status !== 0 || !out.startsWith('OK ')) {
    const detail = errOut || out || `exit ${probe.status}`
    throw new Error(
      `[resolve-hardhat-env] no archive RPC for fork block ${blockNumber}.\n${detail}\n` +
        `Set FORK_URL / MAINNET_RPC_URL in .env.local to an archive endpoint, enable Alchemy ETH_MAINNET, ` +
        `or ensure HTTP_PROXY reaches Infura.`,
    )
  }
  const forkUrl = out.slice(3).trim()
  process.env.FORK_URL = forkUrl
  process.stdout.write(
    `[resolve-hardhat-env] FORK_URL=${maskRpcUrl(forkUrl)} @ block ${blockNumber}\n`,
  )
  return { infuraKey: key, forkUrl, proxyUrl }
}

module.exports = {
  UR_FORK_BLOCK,
  applyHardhatEnv,
  resolveInfuraKey,
  resolveMainnetRpcUrl,
  collectMainnetForkCandidates,
  selectWorkingForkUrl,
  probeArchiveRpc,
  installOutboundProxyDispatcher,
  maskRpcUrl,
  resolveProxyUrl,
}
