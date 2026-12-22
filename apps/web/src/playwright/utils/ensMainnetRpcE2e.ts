import type { Response } from '@playwright/test'
import { readReactAppEnvVar } from 'utilities/src/environment/reactAppRuntimeEnv'

/**
 * Hosts used for mainnet ENS / public JSON-RPC `eth_call` waiters (Identicon, UniTags).
 * Matches monorepo `.env.defaults` browser RPC vars; Playwright loads dotenv via config.
 */
const ETHEREUM_RPC_URL_ENV_KEYS = [
  'REACT_APP_MAINNET_RPC_URL',
  'REACT_APP_RPC_URL_1',
  'REACT_APP_RPC_URL',
  'REACT_APP_PUBLIC_RPC_URL',
  'REACT_APP_INFURA_URL',
  'REACT_APP_ALCHEMY_ETHEREUM_RPC',
  'REACT_APP_QUICKNODE_URL',
  'REACT_APP_ETHEREUM_RPC',
  'MAINNET_RPC_URL',
  'RPC_URL_1',
] as const

/** Aligns with `chainInfo.getQuicknodeEndpointUrl` mainnet shape (no chain infix). */
function addQuicknodeMainnetHostFromEndpointParts(hosts: Set<string>): void {
  const name =
    readReactAppEnvVar('REACT_APP_QUICKNODE_ENDPOINT_NAME')?.trim() ||
    process.env.QUICKNODE_ENDPOINT_NAME?.trim()
  const token =
    readReactAppEnvVar('REACT_APP_QUICKNODE_ENDPOINT_TOKEN')?.trim() ||
    process.env.QUICKNODE_ENDPOINT_TOKEN?.trim()
  if (!name || !token) {
    return
  }
  try {
    hosts.add(new URL(`https://${name}.quiknode.pro/${token}`).hostname.toLowerCase())
  } catch {
    // ignore
  }
}

/** Ethereum mainnet JSON-RPC hosts the browser may use for ENS reverse/forward reads. */
export function ethereumMainnetRpcHostsFromEnv(): string[] {
  const hosts = new Set<string>()
  for (const key of ETHEREUM_RPC_URL_ENV_KEYS) {
    const raw = (key.startsWith('REACT_APP_') ? readReactAppEnvVar(key) : process.env[key])?.trim()
    if (!raw) {
      continue
    }
    try {
      hosts.add(new URL(raw).hostname.toLowerCase())
    } catch {
      // skip non-URL values
    }
  }
  addQuicknodeMainnetHostFromEndpointParts(hosts)
  if (hosts.size === 0) {
    hosts.add('mainnet.infura.io')
    hosts.add('eth-mainnet.g.alchemy.com')
  }
  // `REACT_APP_RPC_USE_BACKEND_PROXY=true` → same-origin `/api/rpc` (Anvil fork in local E2E).
  if (readReactAppEnvVar('REACT_APP_RPC_USE_BACKEND_PROXY') === 'true') {
    hosts.add('localhost')
    hosts.add('127.0.0.1')
    const origin = readReactAppEnvVar('REACT_APP_DOMAIN') ?? process.env.DOMAIN
    if (origin) {
      try {
        hosts.add(new URL(origin).hostname.toLowerCase())
      } catch {
        // ignore
      }
    }
  }
  return [...hosts]
}

/**
 * Predicate for Playwright `waitForResponse`: mainnet (or `/api/rpc`) JSON-RPC `eth_call`
 * used by ethers ENS reverse/forward resolution.
 */
export function createIsEthereumJsonRpcEthCallResponse(allowedHosts: string[]) {
  const hostSet = new Set(allowedHosts.map((h) => h.toLowerCase()))
  return function isEthereumJsonRpcEthCallResponse(response: Response): boolean {
    const req = response.request()
    if (req.method() !== 'POST') {
      return false
    }
    let host: string
    try {
      host = new URL(response.url()).hostname.toLowerCase()
    } catch {
      return false
    }
    if (!hostSet.has(host)) {
      return false
    }
    const body = req.postData()
    if (!body || !body.includes('jsonrpc') || !body.includes('eth_call')) {
      return false
    }
    return response.status() > 0 && response.status() < 500
  }
}
