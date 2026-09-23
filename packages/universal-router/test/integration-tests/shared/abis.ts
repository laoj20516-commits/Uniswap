/**
 * Hardhat compile artifact ABIs — paths must match `artifacts/` after `yarn compile`
 * (remapped deps appear under `artifacts/lib/…` after write-remappings; workspace under `artifacts/@laotl5342/…`).
 */
import type { JsonFragment } from '@ethersproject/abi'
import path from 'path'
import { IPoolManager__factory } from '../../../typechain/factories/lib/v4-periphery/lib/v4-core/src/interfaces/IPoolManager.sol/IPoolManager__factory'

const artifactsRoot = path.resolve(__dirname, '../../../artifacts')

function loadArtifactAbi(relativePath: string): readonly JsonFragment[] {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require(path.join(artifactsRoot, relativePath)).abi
}

export const TOKEN_ABI = loadArtifactAbi('lib/solmate/src/tokens/ERC20.sol/ERC20.json')
export const WETH_ABI = loadArtifactAbi('lib/v4-periphery/src/interfaces/external/IWETH9.sol/IWETH9.json')
export const PERMIT2_ABI = loadArtifactAbi('lib/permit2/src/interfaces/IPermit2.sol/IPermit2.json')
export const INonfungiblePositionManager_ABI = loadArtifactAbi(
  'lib/v3-periphery/contracts/interfaces/INonfungiblePositionManager.sol/INonfungiblePositionManager.json'
)
export const ROUTER_ABI = loadArtifactAbi('contracts/UniversalRouter.sol/UniversalRouter.json')

// eslint-disable-next-line @typescript-eslint/no-require-imports
export const V2_PAIR_ABI = require('@laotl5342/v2-core/abis/IUniswapV2Pair.json').abi

/** PoolManager is not emitted under `artifacts/`; use typechain from v4-core interface compile. */
export const POOL_MANAGER_ABI = IPoolManager__factory.abi
