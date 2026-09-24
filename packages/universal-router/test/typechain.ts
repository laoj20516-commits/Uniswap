/**
 * Slim Hardhat/Mocha entry for generated typechain factories.
 *
 * Value exports load via createRequire + absolute paths under `typechain/factories`
 * so Node/tsx do not treat `Contract.sol/` directory segments as a file extension.
 * Type-only re-exports come from the same generated tree (production layout).
 *
 * Requires `yarn compile` (run-typechain) before Hardhat tests.
 */
import { createRequire } from 'module'
import fs from 'fs'
import path from 'path'

export type { UniversalRouter } from '../typechain/contracts/UniversalRouter.sol/UniversalRouter'
export type { ERC20 } from '../typechain/lib/solmate/src/tokens/ERC20.sol/ERC20'
export type { IPermit2 } from '../typechain/lib/permit2/src/interfaces/IPermit2.sol/IPermit2'
export type { INonfungiblePositionManager } from '../typechain/lib/v3-periphery/contracts/interfaces/INonfungiblePositionManager.sol/INonfungiblePositionManager'
export type { PositionManager } from '../typechain/lib/v4-periphery/src/PositionManager.sol/PositionManager'
export type { IPoolManager } from '../typechain/lib/v4-periphery/lib/v4-core/src/interfaces/IPoolManager.sol/IPoolManager'
export type {
  PoolKeyStruct,
  PoolManager,
} from '../typechain/lib/v4-periphery/lib/v4-core/src/PoolManager.sol/PoolManager'
export type { IWETH9 } from '../typechain/lib/v4-periphery/src/interfaces/external/IWETH9.sol/IWETH9'

const requireFromHere = createRequire(__filename)
const factoriesRoot = path.join(__dirname, '../typechain/factories')

/** Relative paths under typechain/factories (no extension). Keep in sync with scripts/required-typechain-factories.cjs */
const FACTORY_PATHS = {
  UniversalRouter: 'contracts/UniversalRouter.sol/UniversalRouter__factory',
  ERC20: 'lib/solmate/src/tokens/ERC20.sol/ERC20__factory',
  IPermit2: 'lib/permit2/src/interfaces/IPermit2.sol/IPermit2__factory',
  INonfungiblePositionManager:
    'lib/v3-periphery/contracts/interfaces/INonfungiblePositionManager.sol/INonfungiblePositionManager__factory',
  PositionManager: 'lib/v4-periphery/src/PositionManager.sol/PositionManager__factory',
  IPoolManager: 'lib/v4-periphery/lib/v4-core/src/interfaces/IPoolManager.sol/IPoolManager__factory',
  PoolManager: 'lib/v4-periphery/lib/v4-core/src/PoolManager.sol/PoolManager__factory',
  IWETH9: 'lib/v4-periphery/src/interfaces/external/IWETH9.sol/IWETH9__factory',
} as const

function resolveFactoryFile(relativeFactoryPath: string): string {
  const base = path.join(factoriesRoot, relativeFactoryPath)
  for (const ext of ['.ts', '.js'] as const) {
    const candidate = `${base}${ext}`
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate
    }
  }
  throw new Error(
    `Missing typechain factory "${relativeFactoryPath}" under ${factoriesRoot}. Run yarn compile in packages/universal-router.`,
  )
}

function loadFactoryExport<T>(relativeFactoryPath: string, exportName: string): T {
  const filePath = resolveFactoryFile(relativeFactoryPath)
  // Absolute path bypasses Node treating ".sol" as a module extension.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = requireFromHere(filePath) as Record<string, T | undefined>
  const value = mod[exportName]
  if (value === undefined) {
    throw new Error(`typechain module ${filePath} missing export ${exportName}`)
  }
  return value
}

export const UniversalRouter__factory = loadFactoryExport(
  FACTORY_PATHS.UniversalRouter,
  'UniversalRouter__factory',
)
export const ERC20__factory = loadFactoryExport(FACTORY_PATHS.ERC20, 'ERC20__factory')
export const IPermit2__factory = loadFactoryExport(FACTORY_PATHS.IPermit2, 'IPermit2__factory')
export const INonfungiblePositionManager__factory = loadFactoryExport(
  FACTORY_PATHS.INonfungiblePositionManager,
  'INonfungiblePositionManager__factory',
)
export const PositionManager__factory = loadFactoryExport(
  FACTORY_PATHS.PositionManager,
  'PositionManager__factory',
)
export const IPoolManager__factory = loadFactoryExport(FACTORY_PATHS.IPoolManager, 'IPoolManager__factory')
export const PoolManager__factory = loadFactoryExport(FACTORY_PATHS.PoolManager, 'PoolManager__factory')
export const IWETH9__factory = loadFactoryExport(FACTORY_PATHS.IWETH9, 'IWETH9__factory')
