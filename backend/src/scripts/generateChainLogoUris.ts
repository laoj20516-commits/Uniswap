/**
 * 从 tokenlist.json 生成 chain_logo_uris.json，覆盖所有链的 token logo URL
 *
 * 输出格式：{ "chainId_address": "logoURI" }，chainId 与系统 universeChains 定义一致
 *
 * Usage:
 *   yarn generate:chain-logo-uris
 *   yarn generate:chain-logo-uris --tokenlist=apps/web/public/web/tokenlist.json
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'
import { ALL_CHAIN_IDS } from '../constants/universeChains.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

/** tokenlist 使用的 chainId → 系统 chainId（universeChains） */
const TOKENLIST_CHAINID_TO_SYSTEM: Record<number, number> = {
  501000101: 101, // Solana (Uniswap token list) → ChainId.SOLANA
}

function toSystemChainId(tokenlistChainId: number): number {
  return TOKENLIST_CHAINID_TO_SYSTEM[tokenlistChainId] ?? tokenlistChainId
}

function isSystemChainId(chainId: number): boolean {
  return (ALL_CHAIN_IDS as readonly number[]).includes(chainId)
}

type TokenListToken = {
  chainId: number
  address: string
  logoURI?: string
  extensions?: { bridgeInfo?: Record<string, { tokenAddress: string }> }
}

type TokenList = {
  tokens: TokenListToken[]
}

function normalizeAddress(addr: string, chainId: number): string {
  if (!addr || typeof addr !== 'string') return ''
  if (addr.startsWith('0x') && addr.length === 42) {
    return addr.toLowerCase()
  }
  return addr
}

function isValidLogoUrl(url: string): boolean {
  if (!url || typeof url !== 'string') return false
  if (url.startsWith('/') || url.startsWith('./') || url.startsWith('../')) return false
  if (url.startsWith('data:')) return false
  return url.startsWith('http://') || url.startsWith('https://') || url.startsWith('ipfs://')
}

function main() {
  const args = process.argv.slice(2)
  const tokenlistArg = args.find((a) => a.startsWith('--tokenlist='))
  const tokenlistPath = tokenlistArg
    ? tokenlistArg.split('=')[1]
    : path.resolve(__dirname, '../../../apps/web/public/web/tokenlist.json')

  const outDir = path.resolve(__dirname, '../../../apps/web/public/web')
  const outPath = path.join(outDir, 'chain_logo_uris.json')

  if (!fs.existsSync(tokenlistPath)) {
    console.error('Token list not found:', tokenlistPath)
    process.exit(1)
  }

  const raw = fs.readFileSync(tokenlistPath, 'utf-8')
  let data: TokenList
  try {
    data = JSON.parse(raw) as TokenList
  } catch (e) {
    console.error('Failed to parse tokenlist.json:', e)
    process.exit(1)
  }

  const tokens = data.tokens
  if (!Array.isArray(tokens)) {
    console.error('tokenlist.json has no tokens array')
    process.exit(1)
  }

  const result: Record<string, string> = {}

  for (const t of tokens) {
    const rawChainId = t.chainId
    const chainId = toSystemChainId(rawChainId)
    if (!isSystemChainId(chainId)) continue

    const address = normalizeAddress(t.address, chainId)
    if (!address) continue

    const logoURI = t.logoURI
    if (!logoURI || !isValidLogoUrl(logoURI)) continue

    const key = `${chainId}_${address}`
    if (!result[key]) {
      result[key] = logoURI
    }

    if (t.extensions?.bridgeInfo) {
      for (const [rawBridged, info] of Object.entries(t.extensions.bridgeInfo)) {
        const bridgedChainId = toSystemChainId(Number(rawBridged))
        if (!isSystemChainId(bridgedChainId)) continue
        const bridgedAddr = normalizeAddress(info?.tokenAddress ?? '', bridgedChainId)
        if (!bridgedAddr) continue
        const bridgedKey = `${bridgedChainId}_${bridgedAddr}`
        if (!result[bridgedKey]) {
          result[bridgedKey] = logoURI
        }
      }
    }
  }

  const count = Object.keys(result).length
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true })
  }
  fs.writeFileSync(outPath, JSON.stringify(result, null, 2), 'utf-8')
  console.log(`[generate-chain-logo-uris] Wrote ${count} entries to ${outPath}`)
}

main()
