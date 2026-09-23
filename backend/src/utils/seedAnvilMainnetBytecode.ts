/**
 * Seed pinned mainnet Anvil fork with production singleton bytecode from monorepo fixtures.
 * Artifacts: apps/web/src/test-fixtures/anvil/bytecode/*.deployed.json
 * Manifest: apps/web/scripts/anvilMainnetBytecodeManifest.mjs
 */
import { readFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import { getAddress, type Address, type Hex } from 'viem'
import { getRepoRootDir } from './runtimePaths.js'
import { getLogger } from './logger.js'

const log = getLogger()

const BYTECODE_REL_DIR = path.join(
  'apps',
  'web',
  'src',
  'test-fixtures',
  'anvil',
  'bytecode',
)

/** Mirrors anvilMainnetBytecodeManifest.mjs artifact filenames. */
const ARTIFACT_FILES: readonly { file: string; fallbackAddress?: string; required?: boolean }[] = [
  { file: 'multicall3.deployed.json', required: true },
  { file: 'permit2.deployed.json', fallbackAddress: '0x000000000022D473030F116dDEE9F6B43aC78BA3', required: true },
  { file: 'universal-router-v2.deployed.json', required: true },
  { file: 'universal-router-v1-2-v2support.deployed.json', required: true },
  { file: 'unsupported-protocol.deployed.json', required: false },
  { file: 'quoter-v2.deployed.json', required: false },
  { file: 'mixed-route-quoter-v1.deployed.json', required: false },
  { file: 'v4-pool-manager.deployed.json', required: false },
  { file: 'v4-quoter.deployed.json', required: false },
  { file: 'v4-position-manager.deployed.json', required: false },
  { file: 'v4-state-view.deployed.json', required: false },
  { file: 'usdt.deployed.json', fallbackAddress: '0xdAC17F958D2ee523a2206206994597C13D831ec7', required: false },
  { file: 'usdc.deployed.json', fallbackAddress: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', required: false },
  { file: 'weth.deployed.json', fallbackAddress: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2', required: false },
  {
    file: 'token-fee-detector.deployed.json',
    fallbackAddress: '0xbc708B192552e19A088b4C4B8772aEeA83bCf760',
    required: false,
  },
  {
    file: 'fee-on-transfer-detector-fe.deployed.json',
    fallbackAddress: '0x19C97dc2a25845C7f9d1d519c8C2d4809c58b43f',
    // Required: FE useSwapTaxes.validate — diary 20260811-100839 cold eth_call without bytecode.
    required: true,
  },
]

export type MainnetBytecodeSeed = {
  address: Address
  deployedBytecode: Hex
}

function isForkWarmupSkipped(): boolean {
  const raw =
    process.env.ANVIL_PREPARE_SKIP_FORK_WARMUP?.trim() ||
    process.env.REACT_APP_ANVIL_PREPARE_SKIP_FORK_WARMUP?.trim() ||
    ''
  return raw === '1' || raw === 'true'
}

function seedFromArtifactJson(
  artifact: { address?: string; deployedBytecode?: string },
  fallbackAddress?: string,
): MainnetBytecodeSeed | null {
  const addressRaw = artifact.address ?? fallbackAddress
  const deployedBytecode = artifact.deployedBytecode
  if (!addressRaw || !deployedBytecode || deployedBytecode === '0x') {
    return null
  }
  return {
    address: getAddress(addressRaw),
    deployedBytecode: deployedBytecode as Hex,
  }
}

/** Load seeds from repo fixtures; optional artifacts skipped when not synced yet. */
export function loadMainnetBytecodeSeedsFromRepo(repoRoot = getRepoRootDir()): MainnetBytecodeSeed[] {
  const bytecodeDir = path.join(repoRoot, BYTECODE_REL_DIR)
  const seeds: MainnetBytecodeSeed[] = []
  for (const { file, fallbackAddress, required } of ARTIFACT_FILES) {
    const filePath = path.join(bytecodeDir, file)
    if (!existsSync(filePath)) {
      if (required) {
        throw new Error(`seedAnvilMainnetBytecode: missing required artifact ${filePath}`)
      }
      log.debug('[seed-anvil-bytecode] Optional artifact not synced, skipping', { file })
      continue
    }
    const artifact = JSON.parse(readFileSync(filePath, 'utf8')) as {
      address?: string
      deployedBytecode?: string
    }
    const seed = seedFromArtifactJson(artifact, fallbackAddress)
    if (seed) {
      seeds.push(seed)
    }
  }
  return seeds
}

async function anvilSetCode(rpcHttpUrl: string, address: Address, code: Hex): Promise<void> {
  const res = await fetch(rpcHttpUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'anvil_setCode',
      params: [address, code],
    }),
    signal: AbortSignal.timeout(30_000),
  })
  const json = (await res.json()) as { error?: { message?: string } }
  if (json.error) {
    throw new Error(`anvil_setCode(${address}) failed: ${json.error.message ?? 'unknown'}`)
  }
}

export async function seedAnvilMainnetBytecodeOnFork(
  rpcHttpUrl: string,
  options?: { repoRoot?: string; seeds?: MainnetBytecodeSeed[] },
): Promise<void> {
  const seeds = options?.seeds ?? loadMainnetBytecodeSeedsFromRepo(options?.repoRoot)
  for (const { address, deployedBytecode } of seeds) {
    await anvilSetCode(rpcHttpUrl, address, deployedBytecode)
  }
  log.info('[seed-anvil-bytecode] Seeded mainnet singleton bytecode on fork', {
    rpcHttpUrl,
    contractCount: seeds.length,
  })
}

export async function seedAnvilMainnetBytecodeIfEnabled(
  rpcHttpUrl: string,
  anvilPort: number,
): Promise<void> {
  if (isForkWarmupSkipped()) {
    log.debug('[seed-anvil-bytecode] Skipped (ANVIL_PREPARE_SKIP_FORK_WARMUP)', { anvilPort })
    return
  }
  try {
    await seedAnvilMainnetBytecodeOnFork(rpcHttpUrl)
  } catch (err) {
    log.warn('[seed-anvil-bytecode] Failed (swap quote eth_call may lazy-fetch upstream)', {
      anvilPort,
      message: err instanceof Error ? err.message : String(err),
    })
  }
}
