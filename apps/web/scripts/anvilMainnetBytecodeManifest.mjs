/**
 * Mainnet singleton bytecode for Anvil pinned-fork seeding (production parity).
 *
 * Artifacts live under apps/web (TypeScript include). Package sources are copied/validated;
 * rpc snapshots are fetched via `yarn sync:anvil-mainnet-bytecode`.
 *
 * Addresses align with packages/sdk-core/src/addresses.ts MAINNET_ADDRESSES + universal-router deploy-addresses/mainnet.json.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const BYTECODE_DIR = 'apps/web/src/test-fixtures/anvil/bytecode'

/** @typedef {{ id: string, address: string, source: 'package' | 'rpc', artifactPath: string, packageSourcePath?: string, bytecodeField?: string, note?: string, required?: boolean }} MainnetBytecodeContract */

/** @type {readonly MainnetBytecodeContract[]} */
export const MAINNET_BYTECODE_CONTRACTS = [
  {
    id: 'multicall3',
    address: '0xcA11bde05977b3631167028862bE2a173976CA11',
    source: 'package',
    packageSourcePath: 'packages/uniswapx-sdk/integration/fixtures/multicall3.deployed.json',
    artifactPath: `${BYTECODE_DIR}/multicall3.deployed.json`,
    note: 'Multicall3 singleton — extracted from uniswapx-sdk integration multicall.ts (not under abis/)',
    required: true,
  },
  {
    id: 'permit2',
    address: '0x000000000022D473030F116dDEE9F6B43aC78BA3',
    source: 'rpc',
    packageSourcePath: 'packages/smart-order-router/src/abis/Permit2.json',
    bytecodeField: 'deployedBytecode',
    artifactPath: `${BYTECODE_DIR}/permit2.deployed.json`,
    note: 'Permit2 @ pinned block; offline fallback smart-order-router artifact',
    required: true,
  },
  {
    id: 'universal-router-v2',
    address: '0x66a9893cc07d91d95644aedd05d03f95e1dba8af',
    source: 'rpc',
    artifactPath: `${BYTECODE_DIR}/universal-router-v2.deployed.json`,
    note: 'UniversalRouterV2 — swap E2E / permit2Anvil / SDK V2_0 on mainnet',
    required: true,
  },
  {
    id: 'universal-router-v1-2-v2support',
    address: '0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD',
    source: 'rpc',
    artifactPath: `${BYTECODE_DIR}/universal-router-v1-2-v2support.deployed.json`,
    note: 'UniversalRouterV1_2_V2Support — deploy-addresses/mainnet.json',
    required: true,
  },
  {
    id: 'unsupported-protocol',
    address: '0x76D631990d505E4e5b432EEDB852A60897824D68',
    source: 'rpc',
    artifactPath: `${BYTECODE_DIR}/unsupported-protocol.deployed.json`,
    note: 'UnsupportedProtocol module — universal-router deploy-addresses/mainnet.json',
    required: false,
  },
  {
    id: 'quoter-v2',
    address: '0xb27308f9F90D607463bb33eA1BeBb41C27CE5AB6',
    source: 'rpc',
    artifactPath: `${BYTECODE_DIR}/quoter-v2.deployed.json`,
    note: 'V3 QuoterV2 — sdk-core MAINNET quoterAddress',
    required: false,
  },
  {
    id: 'mixed-route-quoter-v1',
    address: '0x84E44095eeBfEC7793Cd7d5b57B7e401D7f1cA2E',
    source: 'rpc',
    artifactPath: `${BYTECODE_DIR}/mixed-route-quoter-v1.deployed.json`,
    note: 'MixedRouteQuoterV1 — sdk-core MAINNET mixedRouteQuoterV1Address',
    required: false,
  },
  {
    id: 'v4-pool-manager',
    address: '0x000000000004444c5dc75cB358380D2e3dE08A90',
    source: 'rpc',
    artifactPath: `${BYTECODE_DIR}/v4-pool-manager.deployed.json`,
    note: 'V4 PoolManager — sdk-core MAINNET v4PoolManagerAddress',
    required: false,
  },
  {
    id: 'v4-quoter',
    address: '0x52f0e24d1c21c8a0cb1e5a5dd6198556bd9e1203',
    source: 'rpc',
    artifactPath: `${BYTECODE_DIR}/v4-quoter.deployed.json`,
    note: 'V4Quoter — sdk-core MAINNET v4QuoterAddress',
    required: false,
  },
  {
    id: 'v4-position-manager',
    address: '0xbd216513d74c8cf14cf4747e6aaa6420ff64ee9e',
    source: 'rpc',
    artifactPath: `${BYTECODE_DIR}/v4-position-manager.deployed.json`,
    note: 'V4 PositionManager — sdk-core MAINNET v4PositionManagerAddress',
    required: false,
  },
  {
    id: 'v4-state-view',
    address: '0x7ffe42c4a5deea5b0fec41c94c136cf115597227',
    source: 'rpc',
    artifactPath: `${BYTECODE_DIR}/v4-state-view.deployed.json`,
    note: 'V4 StateView — sdk-core MAINNET v4StateView',
    required: false,
  },
  {
    id: 'usdt',
    address: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
    source: 'rpc',
    artifactPath: `${BYTECODE_DIR}/usdt.deployed.json`,
    note: 'USDT — anvil_setStorageAt balance seed without upstream get_account',
    required: false,
  },
  {
    id: 'usdc',
    address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
    source: 'rpc',
    artifactPath: `${BYTECODE_DIR}/usdc.deployed.json`,
    note: 'USDC — anvil_setStorageAt balance seed without upstream get_account',
    required: false,
  },
  {
    id: 'weth',
    address: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
    source: 'rpc',
    artifactPath: `${BYTECODE_DIR}/weth.deployed.json`,
    note: 'WETH — wrap/swap E2E eth_call without upstream lazy-fetch',
    required: false,
  },
  {
    id: 'dai',
    address: '0x6B175474E89094C44Da98b954EedeAC495271d0F',
    source: 'rpc',
    artifactPath: `${BYTECODE_DIR}/dai.deployed.json`,
    note: 'DAI — useBestToken connect Multicall3.aggregate3 (STABLECOINS)',
    required: false,
  },
  {
    id: 'wbtc',
    address: '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599',
    source: 'rpc',
    artifactPath: `${BYTECODE_DIR}/wbtc.deployed.json`,
    note: 'WBTC — useBestToken connect Multicall3.aggregate3 (POPULAR_TOKENS)',
    required: false,
  },
  {
    id: 'uni',
    address: '0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984',
    source: 'rpc',
    artifactPath: `${BYTECODE_DIR}/uni.deployed.json`,
    note: 'UNI — useBestToken connect Multicall3.aggregate3 (POPULAR_TOKENS)',
    required: false,
  },
  {
    id: 'token-fee-detector',
    address: '0xbc708B192552e19A088b4C4B8772aEeA83bCf760',
    source: 'rpc',
    artifactPath: `${BYTECODE_DIR}/token-fee-detector.deployed.json`,
    note: 'TokenFeeDetector — SOR enableFeeOnTransferFeeFetching / token-fee-fetcher.ts mainnet',
    required: false,
  },
  {
    id: 'fee-on-transfer-detector-fe',
    address: '0x19C97dc2a25845C7f9d1d519c8C2d4809c58b43f',
    source: 'rpc',
    artifactPath: `${BYTECODE_DIR}/fee-on-transfer-detector-fe.deployed.json`,
    note:
      'FE FeeOnTransferDetector (chainInfo.feeOnTransferDetectorAddress) — useSwapTaxes.validate; diary 20260811-100839 cold eth_call ~6–7s',
    required: false,
  },
]

/** Required artifacts for swap E2E + UR/Permit2 (committed in repo). */
export const REQUIRED_MAINNET_BYTECODE_IDS = MAINNET_BYTECODE_CONTRACTS.filter((c) => c.required).map(
  (c) => c.id,
)

export function resolveRepoPath(relativePath) {
  return path.join(repoRoot, relativePath)
}

export function readPinnedMainnetBlock() {
  const pinnedPath = resolveRepoPath('apps/web/src/test-fixtures/chain/pinned-blocks.json')
  const pinned = JSON.parse(fs.readFileSync(pinnedPath, 'utf8'))
  const block = pinned?.mainnet?.forkBlockNumber
  if (!block) {
    throw new Error(`pinned-blocks.json missing mainnet.forkBlockNumber (${pinnedPath})`)
  }
  return String(block)
}
