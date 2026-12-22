/**
 * Same Permit2 ABI Interface the SDK’s AllowanceProvider uses (official loads
 * `abis/Permit2.json` into ethers `Contract`). Kept in backend because
 * `@laotl5342/permit2-sdk` does not export an Interface from the package root.
 *
 * Load via createRequire from a stable file path (not `import.meta.url`, not a
 * binding named `require`) so production ESM and Jest CJS (ts-jest useESM:false)
 * both resolve `@laotl5342/permit2-sdk/abis/Permit2.json` — see backend/jest.config.js.
 */
import { Interface } from '@ethersproject/abi'
import { createRequire } from 'node:module'
import path from 'node:path'
import { getRepoRootDir } from './runtimePaths.js'

const requirePermit2Json = createRequire(path.join(getRepoRootDir(), 'package.json'))
const Permit2Abi = requirePermit2Json('@laotl5342/permit2-sdk/abis/Permit2.json') as ConstructorParameters<
  typeof Interface
>[0]

export const PERMIT2_INTERFACE = new Interface(Permit2Abi)
