/**
 * Seed pinned mainnet fork with bytecode from monorepo packages (no upstream Infura lazy fetch).
 *
 * Contract list mirrors production swap paths. EIP-7702 local parity is separate:
 * designator `0xef0100||UNISWAP_DELEGATION_ADDRESS` on the test EOA (testWallet / warmupAnvilEip7702TestWallet).
 * The impl address may have no on-chain bytecode at the pinned fork block; check_delegation reads the EOA designator.
 *
 * Regenerate via: yarn sync:anvil-mainnet-bytecode
 *
 * Manifest: apps/web/scripts/anvilMainnetBytecodeManifest.mjs (sdk-core MAINNET + UR deploy-addresses).
 * Artifacts are static JSON imports (webpack-safe); optional entries are omitted when sync skipped a file.
 */
import { getAddress } from 'viem'
import mixedRouteQuoterV1Artifact from 'test-fixtures/anvil/bytecode/mixed-route-quoter-v1.deployed.json'
import multicall3Artifact from 'test-fixtures/anvil/bytecode/multicall3.deployed.json'
import permit2Artifact from 'test-fixtures/anvil/bytecode/permit2.deployed.json'
import quoterV2Artifact from 'test-fixtures/anvil/bytecode/quoter-v2.deployed.json'
import unsupportedProtocolArtifact from 'test-fixtures/anvil/bytecode/unsupported-protocol.deployed.json'
import universalRouterV12Artifact from 'test-fixtures/anvil/bytecode/universal-router-v1-2-v2support.deployed.json'
import universalRouterV2Artifact from 'test-fixtures/anvil/bytecode/universal-router-v2.deployed.json'
import v4PoolManagerArtifact from 'test-fixtures/anvil/bytecode/v4-pool-manager.deployed.json'
import v4PositionManagerArtifact from 'test-fixtures/anvil/bytecode/v4-position-manager.deployed.json'
import v4QuoterArtifact from 'test-fixtures/anvil/bytecode/v4-quoter.deployed.json'
import v4StateViewArtifact from 'test-fixtures/anvil/bytecode/v4-state-view.deployed.json'
import usdtArtifact from 'test-fixtures/anvil/bytecode/usdt.deployed.json'
import usdcArtifact from 'test-fixtures/anvil/bytecode/usdc.deployed.json'
import wethArtifact from 'test-fixtures/anvil/bytecode/weth.deployed.json'
import daiArtifact from 'test-fixtures/anvil/bytecode/dai.deployed.json'
import wbtcArtifact from 'test-fixtures/anvil/bytecode/wbtc.deployed.json'
import uniArtifact from 'test-fixtures/anvil/bytecode/uni.deployed.json'
import feeOnTransferDetectorFeArtifact from 'test-fixtures/anvil/bytecode/fee-on-transfer-detector-fe.deployed.json'

export type MainnetBytecodeSeed = {
  address: `0x${string}`
  deployedBytecode: `0x${string}`
}

function seedFromArtifact(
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
    deployedBytecode: deployedBytecode as `0x${string}`,
  }
}

/** Required production singletons (committed artifacts). */
export const MAINNET_BYTECODE_SEEDS: readonly MainnetBytecodeSeed[] = [
  seedFromArtifact(multicall3Artifact),
  seedFromArtifact(permit2Artifact, '0x000000000022D473030F116dDEE9F6B43aC78BA3'),
  seedFromArtifact(universalRouterV2Artifact),
  seedFromArtifact(universalRouterV12Artifact),
  seedFromArtifact(unsupportedProtocolArtifact),
  seedFromArtifact(quoterV2Artifact),
  seedFromArtifact(mixedRouteQuoterV1Artifact),
  seedFromArtifact(v4PoolManagerArtifact),
  seedFromArtifact(v4QuoterArtifact),
  seedFromArtifact(v4PositionManagerArtifact),
  seedFromArtifact(v4StateViewArtifact),
  seedFromArtifact(usdtArtifact, '0xdAC17F958D2ee523a2206206994597C13D831ec7'),
  seedFromArtifact(usdcArtifact, '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'),
  seedFromArtifact(wethArtifact, '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2'),
  // useBestToken connect Multicall3 set (stablecoins + common bases ERC-20) — avoid Alchemy eth_getCode.
  seedFromArtifact(daiArtifact, '0x6B175474E89094C44Da98b954EedeAC495271d0F'),
  seedFromArtifact(wbtcArtifact, '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599'),
  seedFromArtifact(uniArtifact, '0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984'),
  // FE useSwapTaxes FeeOnTransferDetector (≠ SOR 0xbc708B…) — diary 20260811-100839.
  seedFromArtifact(feeOnTransferDetectorFeArtifact, '0x19C97dc2a25845C7f9d1d519c8C2d4809c58b43f'),
].filter((seed): seed is MainnetBytecodeSeed => seed != null)

async function anvilSetCode(rpcHttpUrl: string, address: string, code: string): Promise<void> {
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

async function ethGetCode(rpcHttpUrl: string, address: string): Promise<string> {
  const res = await fetch(rpcHttpUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'eth_getCode',
      params: [address, 'latest'],
    }),
    signal: AbortSignal.timeout(15_000),
  })
  const json = (await res.json()) as { result?: string; error?: { message?: string } }
  if (json.error) {
    throw new Error(`eth_getCode(${address}) failed: ${json.error.message ?? 'unknown'}`)
  }
  return json.result ?? '0x'
}

function normalizeChainIdHex(chainIdHex: string): string {
  const raw = chainIdHex.trim().toLowerCase()
  if (!raw.startsWith('0x')) {
    return raw
  }
  const body = raw.slice(2).replace(/^0+/, '') || '0'
  return `0x${body}`
}

async function ethChainId(rpcHttpUrl: string): Promise<string> {
  const res = await fetch(rpcHttpUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'eth_chainId',
      params: [],
    }),
    signal: AbortSignal.timeout(15_000),
  })
  const json = (await res.json()) as { result?: string; error?: { message?: string } }
  if (json.error) {
    throw new Error(`eth_chainId failed: ${json.error.message ?? 'unknown'}`)
  }
  if (typeof json.result !== 'string' || !json.result.startsWith('0x')) {
    throw new Error(`eth_chainId invalid result: ${String(json.result)}`)
  }
  return json.result
}

async function isBytecodePresentOnAnvil(rpcHttpUrl: string, address: string): Promise<boolean> {
  const code = await ethGetCode(rpcHttpUrl, address)
  return code !== '0x' && code.length > 10
}

/**
 * Inject known mainnet singleton bytecode locally; safe on pinned fork (matches on-chain deployments).
 * Seeds each missing address individually so newly added artifacts (DAI/WBTC/UNI) still apply when
 * Multicall3 was already present from an earlier prepare snapshot.
 */
export async function seedLocalMainnetBytecodeOnAnvil(rpcHttpUrl: string): Promise<void> {
  const chainIdHex = await ethChainId(rpcHttpUrl)
  // Base / other forks must not receive mainnet address→bytecode overlays.
  if (normalizeChainIdHex(chainIdHex) !== '0x1') {
    return
  }
  for (const { address, deployedBytecode } of MAINNET_BYTECODE_SEEDS) {
    if (await isBytecodePresentOnAnvil(rpcHttpUrl, address)) {
      continue
    }
    await anvilSetCode(rpcHttpUrl, address, deployedBytecode)
  }
}
