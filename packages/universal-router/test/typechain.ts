/**
 * Slim Hardhat/Mocha entry for generated typechain factories.
 *
 * Value exports load via createRequire + absolute paths under `typechain/factories`
 * so Node/tsx do not treat `Contract.sol/` directory segments as a file extension.
 * Type-only re-exports come from the same generated tree (production layout).
 *
 * Factory paths: single source of truth in scripts/required-typechain-factories.cjs
 * (also gated by run-typechain after generate). Requires `yarn compile` before Hardhat tests.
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

import type { UniversalRouter__factory as UniversalRouterFactoryCtor } from '../typechain/factories/contracts/UniversalRouter.sol/UniversalRouter__factory'
import type { ERC20__factory as ERC20FactoryCtor } from '../typechain/factories/lib/solmate/src/tokens/ERC20.sol/ERC20__factory'
import type { IPermit2__factory as IPermit2FactoryCtor } from '../typechain/factories/lib/permit2/src/interfaces/IPermit2.sol/IPermit2__factory'
import type { INonfungiblePositionManager__factory as INonfungiblePositionManagerFactoryCtor } from '../typechain/factories/lib/v3-periphery/contracts/interfaces/INonfungiblePositionManager.sol/INonfungiblePositionManager__factory'
import type { PositionManager__factory as PositionManagerFactoryCtor } from '../typechain/factories/lib/v4-periphery/src/PositionManager.sol/PositionManager__factory'
import type { IPoolManager__factory as IPoolManagerFactoryCtor } from '../typechain/factories/lib/v4-periphery/lib/v4-core/src/interfaces/IPoolManager.sol/IPoolManager__factory'
import type { PoolManager__factory as PoolManagerFactoryCtor } from '../typechain/factories/lib/v4-periphery/lib/v4-core/src/PoolManager.sol/PoolManager__factory'
import type { IWETH9__factory as IWETH9FactoryCtor } from '../typechain/factories/lib/v4-periphery/src/interfaces/external/IWETH9.sol/IWETH9__factory'

const requireFromHere = createRequire(__filename)
const factoriesRoot = path.join(__dirname, '../typechain/factories')

/** `factories/.../Foo__factory.ts` → `{ relativeFactoryPath, exportName }` */
function parseRequiredFactoryRel(relWithFactoriesPrefix: string): {
  relativeFactoryPath: string
  exportName: string
} {
  const withoutPrefix = relWithFactoriesPrefix.replace(/^factories\//, '').replace(/\.ts$/, '')
  const exportName = withoutPrefix.slice(withoutPrefix.lastIndexOf('/') + 1)
  return { relativeFactoryPath: withoutPrefix, exportName }
}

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

function loadFactoryExport(relativeFactoryPath: string, exportName: string): unknown {
  const filePath = resolveFactoryFile(relativeFactoryPath)
  // Absolute path bypasses Node treating ".sol" as a module extension.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = requireFromHere(filePath) as Record<string, unknown>
  const value = mod[exportName]
  if (value === undefined) {
    throw new Error(`typechain module ${filePath} missing export ${exportName}`)
  }
  return value
}

const requiredFactoryRels: string[] = requireFromHere('../scripts/required-typechain-factories.cjs')
const factoriesByExportName = Object.fromEntries(
  requiredFactoryRels.map((rel) => {
    const { relativeFactoryPath, exportName } = parseRequiredFactoryRel(rel)
    return [exportName, loadFactoryExport(relativeFactoryPath, exportName)]
  }),
)

function requireFactory<T>(exportName: string): T {
  const value = factoriesByExportName[exportName]
  if (value === undefined) {
    throw new Error(
      `required-typechain-factories.cjs is missing ${exportName}. Update scripts/required-typechain-factories.cjs.`,
    )
  }
  return value as T
}

export const UniversalRouter__factory = requireFactory<typeof UniversalRouterFactoryCtor>(
  'UniversalRouter__factory',
)
export const ERC20__factory = requireFactory<typeof ERC20FactoryCtor>('ERC20__factory')
export const IPermit2__factory = requireFactory<typeof IPermit2FactoryCtor>('IPermit2__factory')
export const INonfungiblePositionManager__factory =
  requireFactory<typeof INonfungiblePositionManagerFactoryCtor>('INonfungiblePositionManager__factory')
export const PositionManager__factory = requireFactory<typeof PositionManagerFactoryCtor>(
  'PositionManager__factory',
)
export const IPoolManager__factory = requireFactory<typeof IPoolManagerFactoryCtor>('IPoolManager__factory')
export const PoolManager__factory = requireFactory<typeof PoolManagerFactoryCtor>('PoolManager__factory')
export const IWETH9__factory = requireFactory<typeof IWETH9FactoryCtor>('IWETH9__factory')
