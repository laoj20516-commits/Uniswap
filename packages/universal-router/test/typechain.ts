/**
 * Slim Hardhat/Mocha entry for typechain factories.
 *
 * Value exports load via createRequire + absolute paths so Node/tsx do not treat
 * `Contract.sol/` directory segments as a file extension (MODULE_NOT_FOUND on Linux).
 * Type-only re-exports stay as `export type` (erased at runtime).
 */
import { createRequire } from 'module'
import path from 'path'

import type { UniversalRouter } from '../typechain/contracts/UniversalRouter.sol/UniversalRouter'
import type { ERC20 } from '../typechain/lib/solmate/src/tokens/ERC20.sol/ERC20'
import type { IPermit2 } from '../typechain/lib/permit2/src/interfaces/IPermit2.sol/IPermit2'
import type { INonfungiblePositionManager } from '../typechain/lib/v3-periphery/contracts/interfaces/INonfungiblePositionManager.sol/INonfungiblePositionManager'
import type { PositionManager } from '../typechain/lib/v4-periphery/src/PositionManager.sol/PositionManager'
import type { IPoolManager } from '../typechain/lib/v4-periphery/lib/v4-core/src/interfaces/IPoolManager.sol/IPoolManager'
import type {
  PoolKeyStruct,
  PoolManager,
} from '../typechain/lib/v4-periphery/lib/v4-core/src/PoolManager.sol/PoolManager'
import type { IWETH9 } from '../typechain/lib/v4-periphery/src/interfaces/external/IWETH9.sol/IWETH9'

export type {
  UniversalRouter,
  ERC20,
  IPermit2,
  INonfungiblePositionManager,
  PositionManager,
  IPoolManager,
  PoolKeyStruct,
  PoolManager,
  IWETH9,
}

const requireFromHere = createRequire(__filename)
const factoriesRoot = path.join(__dirname, '../typechain/factories')

function loadFactoryExport<T>(relativeFactoryPath: string, exportName: string): T {
  const base = path.join(factoriesRoot, relativeFactoryPath)
  const errors: string[] = []
  for (const ext of ['.ts', '.js', '']) {
    const candidate = ext ? `${base}${ext}` : base
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const mod = requireFromHere(candidate) as Record<string, T>
      const value = mod[exportName]
      if (value !== undefined) {
        return value
      }
      errors.push(`${candidate}: missing export ${exportName}`)
    } catch (error) {
      errors.push(`${candidate}: ${(error as Error).message}`)
    }
  }
  throw new Error(
    `typechain factory ${exportName} not found under ${relativeFactoryPath}. Tried:\n${errors.map((e) => `  - ${e}`).join('\n')}`,
  )
}

export const UniversalRouter__factory = loadFactoryExport(
  'contracts/UniversalRouter.sol/UniversalRouter__factory',
  'UniversalRouter__factory',
)
export const ERC20__factory = loadFactoryExport(
  'lib/solmate/src/tokens/ERC20.sol/ERC20__factory',
  'ERC20__factory',
)
export const IPermit2__factory = loadFactoryExport(
  'lib/permit2/src/interfaces/IPermit2.sol/IPermit2__factory',
  'IPermit2__factory',
)
export const INonfungiblePositionManager__factory = loadFactoryExport(
  'lib/v3-periphery/contracts/interfaces/INonfungiblePositionManager.sol/INonfungiblePositionManager__factory',
  'INonfungiblePositionManager__factory',
)
export const PositionManager__factory = loadFactoryExport(
  'lib/v4-periphery/src/PositionManager.sol/PositionManager__factory',
  'PositionManager__factory',
)
export const IPoolManager__factory = loadFactoryExport(
  'lib/v4-periphery/lib/v4-core/src/interfaces/IPoolManager.sol/IPoolManager__factory',
  'IPoolManager__factory',
)
export const PoolManager__factory = loadFactoryExport(
  'lib/v4-periphery/lib/v4-core/src/PoolManager.sol/PoolManager__factory',
  'PoolManager__factory',
)
export const IWETH9__factory = loadFactoryExport(
  'lib/v4-periphery/src/interfaces/external/IWETH9.sol/IWETH9__factory',
  'IWETH9__factory',
)
