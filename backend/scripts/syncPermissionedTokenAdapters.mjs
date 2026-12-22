#!/usr/bin/env node
/**
 * Discover PermissionsAdapter addresses from factory events and write them into
 * backend/data/permissionedTokens.registry.json (and optionally sync frontend TS).
 *
 * Usage:
 *   node backend/scripts/syncPermissionedTokenAdapters.mjs
 *   RPC_URL_1=https://... node backend/scripts/syncPermissionedTokenAdapters.mjs --dry-run
 */
import { id as eventId } from '@ethersproject/hash'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const backendRoot = path.resolve(__dirname, '..')
const repoRoot = path.resolve(backendRoot, '..')
const registryPath = path.join(backendRoot, 'data', 'permissionedTokens.registry.json')
const frontendRegistryPath = path.resolve(
  backendRoot,
  '..',
  'packages',
  'uniswap',
  'src',
  'data',
  'permissionedTokens',
  'registry.ts',
)

const PERMISSIONS_ADAPTER_CREATED = eventId('PermissionsAdapterCreated(address,address)')
const PERMISSIONS_ADAPTER_VERIFIED = eventId('PermissionsAdapterVerified(address,address)')
const MAINNET_FACTORIES = [
  '0x7DA911490Ca4663E572eA9C8154f3CdEbCE16452',
  '0x38f9Ab57FBE2704EbB727cB20e33201aF0E5F961',
]

const CHUNK_SIZE = Number(process.env.ADAPTER_LOG_CHUNK_SIZE ?? 2000)
const dryRun = process.argv.includes('--dry-run')

function loadEnvLocal() {
  const envPath = path.join(repoRoot, '.env.local')
  if (!fs.existsSync(envPath)) {
    return
  }
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) {
      continue
    }
    const index = trimmed.indexOf('=')
    const key = trimmed.slice(0, index).trim()
    const value = trimmed.slice(index + 1).trim()
    if (!process.env[key]) {
      process.env[key] = value
    }
  }
}

loadEnvLocal()

function resolveRpcUrl(chainId) {
  if (chainId === 1) {
    return (
      process.env.RPC_URL_1?.trim() ||
      process.env.MAINNET_RPC_URL?.trim() ||
      process.env.ETH_RPC_URL?.trim() ||
      'https://ethereum.publicnode.com'
    )
  }
  throw new Error(`Unsupported chainId ${chainId} for adapter discovery`)
}

async function rpcCall(rpcUrl, method, params) {
  const response = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  const payload = await response.json()
  if (payload.error) {
    throw new Error(`${method}: ${JSON.stringify(payload.error)}`)
  }
  return payload.result
}

async function getHeadBlock(rpcUrl) {
  return Number.parseInt(await rpcCall(rpcUrl, 'eth_blockNumber', []), 16)
}

async function getLogs(rpcUrl, { fromBlock, toBlock, address, topics }) {
  const result = await rpcCall(rpcUrl, 'eth_getLogs', [
    {
      fromBlock: `0x${fromBlock.toString(16)}`,
      toBlock: `0x${toBlock.toString(16)}`,
      address,
      topics,
    },
  ])
  return Array.isArray(result) ? result : []
}

async function sleep(ms) {
  await new Promise((resolve) => setTimeout(resolve, ms))
}

async function getLogsWithRetry(rpcUrl, params, retries = 3) {
  for (let attempt = 0; attempt < retries; attempt += 1) {
    try {
      return await getLogs(rpcUrl, params)
    } catch (error) {
      const message = String(error.message ?? error)
      if (message.includes('429') || message.includes('temporarily unavailable')) {
        await sleep(250 * (attempt + 1))
        continue
      }
      throw error
    }
  }
  throw new Error('getLogs retries exhausted')
}

function decodeAdapterLog(log) {
  const adapter = `0x${log.topics[1].slice(26)}`
  const token = `0x${log.topics[2].slice(26)}`
  return {
    adapter,
    token: token.toLowerCase(),
    blockNumber: Number.parseInt(log.blockNumber, 16),
    txHash: log.transactionHash,
  }
}

async function discoverAdaptersForFactory(rpcUrl, factoryAddress, fromBlock) {
  const head = await getHeadBlock(rpcUrl)
  const adaptersByToken = new Map()

  for (let from = fromBlock; from <= head; from += CHUNK_SIZE) {
    const to = Math.min(from + CHUNK_SIZE - 1, head)
    let logs = []
    try {
      logs = await getLogsWithRetry(rpcUrl, {
        fromBlock: from,
        toBlock: to,
        address: factoryAddress,
        topics: [PERMISSIONS_ADAPTER_CREATED],
      })
    } catch (error) {
      // Some RPC tiers only allow tiny ranges — retry in 10-block slices.
      if (!String(error.message).includes('block range')) {
        throw error
      }
      for (let subFrom = from; subFrom <= to; subFrom += 10) {
        const subTo = Math.min(subFrom + 9, to)
        const subLogs = await getLogs(rpcUrl, {
          fromBlock: subFrom,
          toBlock: subTo,
          address: factoryAddress,
          topics: [PERMISSIONS_ADAPTER_CREATED],
        })
        logs.push(...subLogs)
      }
    }

    for (const log of logs) {
      const decoded = decodeAdapterLog(log)
      adaptersByToken.set(decoded.token, decoded)
    }
  }

  // Prefer verified adapters when both exist for the same token.
  for (let from = fromBlock; from <= head; from += CHUNK_SIZE) {
    const to = Math.min(from + CHUNK_SIZE - 1, head)
    let logs = []
    try {
      logs = await getLogs(rpcUrl, {
        fromBlock: from,
        toBlock: to,
        address: factoryAddress,
        topics: [PERMISSIONS_ADAPTER_VERIFIED],
      })
    } catch (error) {
      if (!String(error.message).includes('block range')) {
        throw error
      }
      for (let subFrom = from; subFrom <= to; subFrom += 10) {
        const subTo = Math.min(subFrom + 9, to)
        const subLogs = await getLogs(rpcUrl, {
          fromBlock: subFrom,
          toBlock: subTo,
          address: factoryAddress,
          topics: [PERMISSIONS_ADAPTER_VERIFIED],
        })
        logs.push(...subLogs)
      }
    }
    for (const log of logs) {
      const decoded = decodeAdapterLog(log)
      adaptersByToken.set(decoded.token, { ...decoded, verified: true })
    }
  }

  return adaptersByToken
}

function loadRegistry() {
  const raw = fs.readFileSync(registryPath, 'utf8')
  return JSON.parse(raw)
}

function writeRegistry(payload) {
  fs.writeFileSync(registryPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
}

function syncFrontendRegistryTs(tokens) {
  const body = tokens
    .map((token) => {
      const lines = [
        '  {',
        `    chainId: ${token.chainId},`,
        `    address: '${token.address}',`,
        `    symbol: '${token.symbol}',`,
      ]
      if (token.usesProxy) {
        lines.push('    usesProxy: true,')
      }
      if (token.adapterAddress) {
        lines.push(`    adapterAddress: '${token.adapterAddress}',`)
      }
      if (token.kycUrl) {
        lines.push(`    kycUrl: '${token.kycUrl}',`)
      }
      lines.push('  },')
      return lines.join('\n')
    })
    .join('\n')

  const contents = `/**
 * Local permissioned-token registry aligned with backend \`permissionedTokens.registry.json\`
 * and UniswapX \`PERMISSIONED_TOKENS\`.
 */
export type PermissionedTokenRecord = {
  chainId: number
  address: string
  symbol: string
  usesProxy?: boolean
  adapterAddress?: string
  kycUrl?: string
}

export const LOCAL_PERMISSIONED_TOKENS: readonly PermissionedTokenRecord[] = [
${body}
]

export function findPermissionedToken(
  chainId: number | undefined,
  tokenAddress: string | undefined,
): PermissionedTokenRecord | undefined {
  if (chainId === undefined || !tokenAddress) {
    return undefined
  }
  const needle = tokenAddress.toLowerCase()
  return LOCAL_PERMISSIONED_TOKENS.find(
    (token) => token.chainId === chainId && token.address.toLowerCase() === needle,
  )
}

export function listPermissionedTokenAddressesForChain(chainId: number | undefined): string[] {
  if (chainId === undefined) {
    return []
  }
  return LOCAL_PERMISSIONED_TOKENS.filter((token) => token.chainId === chainId).map(
    (token) => token.address,
  )
}

export function isKnownPermissionedTokenAddress(
  chainId: number | undefined,
  tokenAddress: string | undefined,
): boolean {
  return findPermissionedToken(chainId, tokenAddress) !== undefined
}
`
  fs.writeFileSync(frontendRegistryPath, contents, 'utf8')
}

async function main() {
  const registry = loadRegistry()
  const tokens = Array.isArray(registry.tokens) ? registry.tokens : []
  const mainnetTokens = tokens.filter((token) => token.chainId === 1)
  if (mainnetTokens.length === 0) {
    console.log('No mainnet tokens in registry; nothing to discover.')
    return
  }

  const rpcUrl = resolveRpcUrl(1)
  console.log(`Using RPC ${rpcUrl}`)
  const fromBlock = Number(process.env.ADAPTER_DISCOVERY_FROM_BLOCK ?? 24_500_000)
  const adaptersByToken = new Map()
  for (const factoryAddress of MAINNET_FACTORIES) {
    console.log(`Scanning factory ${factoryAddress} from block ${fromBlock}…`)
    const discovered = await discoverAdaptersForFactory(rpcUrl, factoryAddress, fromBlock)
    for (const [token, entry] of discovered.entries()) {
      adaptersByToken.set(token, entry)
    }
  }
  console.log(`Discovered ${adaptersByToken.size} adapter(s) from factory events`)

  let updated = 0
  for (const token of tokens) {
    const discovered = adaptersByToken.get(token.address.toLowerCase())
    if (!discovered) {
      console.log(`No adapter found for ${token.symbol} (${token.address})`)
      continue
    }
    if (token.adapterAddress?.toLowerCase() === discovered.adapter.toLowerCase()) {
      console.log(`${token.symbol}: adapter already set (${discovered.adapter})`)
      continue
    }
    console.log(`${token.symbol}: adapter ${discovered.adapter} @ block ${discovered.blockNumber}`)
    token.adapterAddress = discovered.adapter
    updated += 1
  }

  if (updated === 0) {
    console.log('Registry unchanged.')
    return
  }

  if (dryRun) {
    console.log('Dry run — would write:', JSON.stringify(registry, null, 2))
    return
  }

  registry.syncedAt = new Date().toISOString()
  writeRegistry(registry)
  syncFrontendRegistryTs(tokens)
  console.log(`Updated ${updated} token(s) in ${registryPath} and ${frontendRegistryPath}`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
