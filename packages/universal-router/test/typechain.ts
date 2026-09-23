/**
 * Slim Hardhat/Mocha entry for @universal-router/typechain — avoids loading the full typechain barrel under ts-node.
 */
export type { UniversalRouter } from '../typechain/contracts/UniversalRouter.sol/UniversalRouter'
export { UniversalRouter__factory } from '../typechain/factories/contracts/UniversalRouter.sol/UniversalRouter__factory'

export { ERC20__factory } from '../typechain/factories/lib/solmate/src/tokens/ERC20.sol/ERC20__factory'
export type { ERC20 } from '../typechain/lib/solmate/src/tokens/ERC20.sol/ERC20'

export { IPermit2__factory } from '../typechain/factories/lib/permit2/src/interfaces/IPermit2.sol/IPermit2__factory'
export type { IPermit2 } from '../typechain/lib/permit2/src/interfaces/IPermit2.sol/IPermit2'

export { INonfungiblePositionManager__factory } from '../typechain/factories/lib/v3-periphery/contracts/interfaces/INonfungiblePositionManager.sol/INonfungiblePositionManager__factory'
export type { INonfungiblePositionManager } from '../typechain/lib/v3-periphery/contracts/interfaces/INonfungiblePositionManager.sol/INonfungiblePositionManager'

export { PositionManager__factory } from '../typechain/factories/lib/v4-periphery/src/PositionManager.sol/PositionManager__factory'
export type { PositionManager } from '../typechain/lib/v4-periphery/src/PositionManager.sol/PositionManager'

export { IPoolManager__factory } from '../typechain/factories/lib/v4-periphery/lib/v4-core/src/interfaces/IPoolManager.sol/IPoolManager__factory'
export { PoolManager__factory } from '../typechain/factories/lib/v4-periphery/lib/v4-core/src/PoolManager.sol/PoolManager__factory'
export type { IPoolManager } from '../typechain/lib/v4-periphery/lib/v4-core/src/interfaces/IPoolManager.sol/IPoolManager'
export type {
  PoolKeyStruct,
  PoolManager,
} from '../typechain/lib/v4-periphery/lib/v4-core/src/PoolManager.sol/PoolManager'

export { IWETH9__factory } from '../typechain/factories/lib/v4-periphery/src/interfaces/external/IWETH9.sol/IWETH9__factory'
export type { IWETH9 } from '../typechain/lib/v4-periphery/src/interfaces/external/IWETH9.sol/IWETH9'
