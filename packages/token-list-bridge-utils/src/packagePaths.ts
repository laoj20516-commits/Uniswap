import { existsSync, readFileSync } from 'fs'
import { dirname, resolve } from 'path'

const PACKAGE_NAME = '@laotl5342/token-list-bridge-utils'

function readPackageName(packageJsonPath: string): string | undefined {
  try {
    return (JSON.parse(readFileSync(packageJsonPath, 'utf-8')) as { name?: string }).name
  } catch {
    return undefined
  }
}

/**
 * Directory `packages/token-list-bridge-utils`.
 * Jest/ts-jest compiles to CJS where `__dirname` is `src/`; tsx ESM walks from cwd when absent.
 */
export function getTokenListBridgeUtilsPackageRoot(): string {
  if (typeof __dirname !== 'undefined') {
    return resolve(__dirname, '..')
  }

  const searchRoots = [process.cwd(), resolve(process.cwd(), 'packages', 'token-list-bridge-utils')]
  for (const root of searchRoots) {
    let dir = root
    for (let i = 0; i < 8; i++) {
      const pkgJson = resolve(dir, 'package.json')
      if (existsSync(pkgJson) && readPackageName(pkgJson) === PACKAGE_NAME) {
        return dir
      }
      const parent = dirname(dir)
      if (parent === dir) {
        break
      }
      dir = parent
    }
  }

  return resolve(process.cwd(), 'packages', 'token-list-bridge-utils')
}

export function getMonorepoRootFromPackageRoot(packageRoot: string): string {
  return resolve(packageRoot, '../..')
}
