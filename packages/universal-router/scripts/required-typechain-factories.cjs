/**
 * Hardhat test factories that must exist after `run-typechain`
 * (loaded by test/typechain.ts via absolute paths).
 * Single source of truth — test/typechain.ts and run-typechain.cjs both require this list.
 */
module.exports = [
  'factories/contracts/UniversalRouter.sol/UniversalRouter__factory.ts',
  'factories/lib/solmate/src/tokens/ERC20.sol/ERC20__factory.ts',
  'factories/lib/permit2/src/interfaces/IPermit2.sol/IPermit2__factory.ts',
  'factories/lib/v3-periphery/contracts/interfaces/INonfungiblePositionManager.sol/INonfungiblePositionManager__factory.ts',
  'factories/lib/v4-periphery/src/PositionManager.sol/PositionManager__factory.ts',
  'factories/lib/v4-periphery/lib/v4-core/src/interfaces/IPoolManager.sol/IPoolManager__factory.ts',
  'factories/lib/v4-periphery/lib/v4-core/src/PoolManager.sol/PoolManager__factory.ts',
  'factories/lib/v4-periphery/src/interfaces/external/IWETH9.sol/IWETH9__factory.ts',
]
