/**
 * Archive RPC for pinned-block bytecode sync — same candidate order as run-anvil-fork.mjs.
 * Uses Foundry `cast` only (matches universal-router compare-mainnet-bytecode.cjs).
 */
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { resolveAnvilForkUrlCandidates } from './anvilForkUrlCandidates.mjs'

/** @param {Record<string, string | undefined>} env */
export function resolveBytecodeSyncRpcCandidates(env = process.env) {
  const quickNodeUrl = env.QUICKNODE_MAINNET_RPC_URL?.trim() || env.QUICKNODE_RPC_URL?.trim() || null
  const preferEnvRpc =
    env.ANVIL_PREFER_ENV_RPC_FOR_FORK === '1' ||
    String(env.ANVIL_PREFER_ENV_RPC_FOR_FORK ?? 'true').toLowerCase() === 'true'

  return resolveAnvilForkUrlCandidates({
    mode: 'mainnet',
    env,
    preferEnvRpc,
    quickNodeUrl,
    playwrightE2e: false,
  })
}

export function maskRpcUrl(url) {
  return String(url).replace(/\/v3\/[^/]+/, '/v3/***')
}

let cachedCastExecutable

export function resolveCastExecutable() {
  if (cachedCastExecutable) {
    return cachedCastExecutable
  }
  const home = process.env.USERPROFILE || process.env.HOME || ''
  const candidates = [
    process.env.CAST_PATH,
    home ? path.join(home, '.foundry', 'bin', process.platform === 'win32' ? 'cast.exe' : 'cast') : null,
    'cast',
  ].filter(Boolean)
  for (const candidate of candidates) {
    try {
      execFileSync(candidate, ['--version'], { stdio: 'ignore' })
      cachedCastExecutable = candidate
      return candidate
    } catch {
      // try next
    }
  }
  throw new Error('cast executable not found (install Foundry or set CAST_PATH)')
}

function runCast(args) {
  return execFileSync(resolveCastExecutable(), args, {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    timeout: 120_000,
  }).trim()
}

/** Returns first archive RPC that responds to eth_blockNumber at pinned block (via cast). */
export function selectArchiveRpc(candidates) {
  for (const rpcUrl of candidates) {
    try {
      runCast(['block-number', '--rpc-url', rpcUrl])
      return rpcUrl
    } catch {
      // try next candidate silently
    }
  }
  return null
}

/** eth_getCode at pinned block — production path for UR bytecode snapshots. */
export function getCodeAtPinnedBlock(rpcUrl, address, blockNumber) {
  const code = runCast(['code', address, '--rpc-url', rpcUrl, '--block', blockNumber])
  if (!code || code === '0x') {
    throw new Error(`empty bytecode for ${address} @ ${blockNumber}`)
  }
  return code.startsWith('0x') ? code : `0x${code}`
}
