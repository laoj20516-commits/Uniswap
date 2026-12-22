import { ethers } from 'hardhat'
import { UniversalRouter, UniversalRouter__factory } from '../../typechain'
import {
  PERMIT2_ADDRESS,
  V2_FACTORY_MAINNET,
  V2_INIT_CODE_HASH_MAINNET,
  V3_FACTORY_MAINNET,
  V3_INIT_CODE_HASH_MAINNET,
  V3_NFT_POSITION_MANAGER_MAINNET,
  V4_POOL_MANAGER_MAINNET,
  V4_POSITION_MANAGER_MAINNET,
  WETH,
} from './constants'

/**
 * Deploy UniversalRouter wired to **mainnet** v4 PoolManager + PositionManager by default.
 * Local redeploy of PositionManager is intentionally avoided (compiled bytecode exceeds EIP-170).
 *
 * @param _owner Unused when using mainnet v4 addresses (kept for call-site compatibility).
 * @param v4PoolManager Override PoolManager (defaults to mainnet).
 * @param mockReentrantWETH Optional WETH mock for reentrancy tests.
 * @param v4PositionManager Override PositionManager (defaults to mainnet).
 */
export async function deployRouter(
  _owner?: string,
  v4PoolManager: string = V4_POOL_MANAGER_MAINNET,
  mockReentrantWETH?: string,
  v4PositionManager: string = V4_POSITION_MANAGER_MAINNET
): Promise<UniversalRouter> {
  const routerParameters = {
    permit2: PERMIT2_ADDRESS,
    weth9: mockReentrantWETH ?? WETH,
    v2Factory: V2_FACTORY_MAINNET,
    v3Factory: V3_FACTORY_MAINNET,
    pairInitCodeHash: V2_INIT_CODE_HASH_MAINNET,
    poolInitCodeHash: V3_INIT_CODE_HASH_MAINNET,
    v4PoolManager,
    permissionsAdapterFactory: ethers.constants.AddressZero,
    v3NFTPositionManager: V3_NFT_POSITION_MANAGER_MAINNET,
    v4PositionManager,
    spokePool: ethers.constants.AddressZero,
  }

  const [signer] = await ethers.getSigners()
  return new UniversalRouter__factory(signer).deploy(routerParameters)
}

export default deployRouter
