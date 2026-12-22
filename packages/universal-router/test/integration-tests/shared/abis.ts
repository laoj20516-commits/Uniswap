/**
 * Hardhat compile artifact ABIs — paths must match `artifacts/` after `yarn compile`
 * (remapped deps appear under `artifacts/lib/…` after write-remappings; workspace under `artifacts/@laotl5342/…`).
 *
 * Load via absolute `path.join` + `require` — never `import` typechain paths that contain a
 * `.sol` directory segment. Node/tsx treat `.sol` as a file extension and fail with MODULE_NOT_FOUND
 * on Linux even when the factory `.ts` exists on disk.
 */
import type { JsonFragment } from '@ethersproject/abi'
import fs from 'fs'
import path from 'path'

const artifactsRoot = path.resolve(__dirname, '../../../artifacts')

function loadArtifactAbi(relativePath: string): readonly JsonFragment[] {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require(path.join(artifactsRoot, relativePath)).abi
}

function loadFirstArtifactAbi(relativePaths: readonly string[]): readonly JsonFragment[] {
  for (const relativePath of relativePaths) {
    const full = path.join(artifactsRoot, relativePath)
    if (fs.existsSync(full)) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      return require(full).abi
    }
  }
  throw new Error(
    `Missing Hardhat artifact ABI. Tried:\n${relativePaths.map((p) => `  - ${p}`).join('\n')}\nRun yarn compile in packages/universal-router.`,
  )
}

export const TOKEN_ABI = loadArtifactAbi('lib/solmate/src/tokens/ERC20.sol/ERC20.json')
export const WETH_ABI = loadArtifactAbi('lib/v4-periphery/src/interfaces/external/IWETH9.sol/IWETH9.json')
export const PERMIT2_ABI = loadArtifactAbi('lib/permit2/src/interfaces/IPermit2.sol/IPermit2.json')
export const INonfungiblePositionManager_ABI = loadArtifactAbi(
  'lib/v3-periphery/contracts/interfaces/INonfungiblePositionManager.sol/INonfungiblePositionManager.json',
)
export const ROUTER_ABI = loadArtifactAbi('contracts/UniversalRouter.sol/UniversalRouter.json')

// eslint-disable-next-line @typescript-eslint/no-require-imports
export const V2_PAIR_ABI = require('@laotl5342/v2-core/abis/IUniswapV2Pair.json').abi

/** PoolManager interface — prefer vendored lib path; npm layout is a compile fallback. */
export const POOL_MANAGER_ABI = loadFirstArtifactAbi([
  'lib/v4-periphery/lib/v4-core/src/interfaces/IPoolManager.sol/IPoolManager.json',
  'node_modules/@uniswap/v4-core/src/interfaces/IPoolManager.sol/IPoolManager.json',
])
