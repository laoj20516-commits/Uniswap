#!/usr/bin/env node
/**
 * Probe local chainlist.org/rpcs.json and print working public RPC URLs.
 *
 * Usage:
 *   yarn workspace @uniswap/interface probe:chainlist-rpcs
 *   yarn workspace @uniswap/interface probe:chainlist-rpcs -- --chainId 1 --max 10
 *   yarn workspace @uniswap/interface probe:chainlist-rpcs -- --chainId 8453 --write-env
 */

import { writeFileSync, existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  getChainlistPublicRpcUrls,
  resolveChainlistRpcsJsonPath,
} from './chainlistRpcCatalog.mjs'
import { probeRpcUrl } from './probeRpcUrl.mjs'
import { getRepoRootDir } from './utils/repoPaths.mjs'

function parseArgs(argv) {
  const out = {
    chainId: 1,
    max: 12,
    writeEnv: false,
    json: false,
    blockNumber: '',
  }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--chainId' && argv[i + 1]) {
      out.chainId = Number.parseInt(argv[++i], 10)
    } else if (arg === '--max' && argv[i + 1]) {
      out.max = Number.parseInt(argv[++i], 10)
    } else if (arg === '--block' && argv[i + 1]) {
      out.blockNumber = argv[++i]
    } else if (arg === '--write-env') {
      out.writeEnv = true
    } else if (arg === '--json') {
      out.json = true
    }
  }
  return out
}

function expectedChainIdHex(chainId) {
  return `0x${chainId.toString(16)}`
}

function blockNumberToHex(blockNumber) {
  const n = Number.parseInt(String(blockNumber), 10)
  if (!Number.isFinite(n) || n < 0) return undefined
  return `0x${n.toString(16)}`
}

function envKeyForChain(chainId) {
  if (chainId === 1) return 'ANVIL_FORK_URL'
  if (chainId === 8453) return 'ANVIL_FORK_URL_BASE'
  return `ANVIL_FORK_URL_${chainId}`
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const repoRoot = getRepoRootDir()
  const catalogPath = resolveChainlistRpcsJsonPath(repoRoot)

  if (!existsSync(catalogPath)) {
    console.error(`❌ chainlist catalog not found: ${catalogPath}`)
    process.exit(1)
  }

  const candidates = getChainlistPublicRpcUrls({
    chainId: args.chainId,
    repoRoot,
    maxUrls: args.max,
  })

  if (candidates.length === 0) {
    console.error(`❌ no suitable HTTPS RPC URLs for chainId ${args.chainId} in ${catalogPath}`)
    process.exit(1)
  }

  const blockHex = args.blockNumber ? blockNumberToHex(args.blockNumber) : undefined
  const expected = expectedChainIdHex(args.chainId)

  const probed = []
  for (const url of candidates) {
    const ok = await probeRpcUrl(url, {
      expectedChainIdHex: expected,
      blockNumberHex: blockHex,
    })
    probed.push({ url, ok })
  }

  const working = probed.filter((p) => p.ok).map((p) => p.url)

  if (args.json) {
    console.log(JSON.stringify({ chainId: args.chainId, catalogPath, working, probed }, null, 2))
  } else {
    console.log(`chainId ${args.chainId} — catalog: ${catalogPath}`)
    console.log(`candidates: ${candidates.length}, working: ${working.length}`)
    for (const row of probed) {
      console.log(`${row.ok ? '✓' : '✗'} ${row.url}`)
    }
    if (working[0]) {
      console.log(`\nRecommended ${envKeyForChain(args.chainId)}=${working[0]}`)
    }
  }

  if (args.writeEnv && working[0]) {
    const envLocal = join(repoRoot, '.env.local')
    const key = envKeyForChain(args.chainId)
    const line = `${key}=${working[0]}`
    let body = existsSync(envLocal) ? readFileSync(envLocal, 'utf8') : ''
    const prefix = `${key}=`
    const lines = body.length > 0 ? body.split('\n') : []
    const keyIndex = lines.findIndex((row) => row.startsWith(prefix))
    if (keyIndex >= 0) {
      lines[keyIndex] = line
      body = lines.join('\n')
    } else {
      body = `${body.trimEnd()}${body.length > 0 ? '\n' : ''}${line}\n`
    }
    writeFileSync(envLocal, body, 'utf8')
    console.log(`\nWrote ${line} to ${envLocal}`)
  }

  process.exit(working.length > 0 ? 0 : 1)
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
