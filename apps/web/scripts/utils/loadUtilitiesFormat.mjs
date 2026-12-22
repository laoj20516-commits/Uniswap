/**
 * Load `packages/utilities/src/format/*.ts` from Node scripts (jiti, same idea as setupProxy.utils.js).
 */
import { createRequire } from 'node:module'
import path from 'node:path'

import { getRepoRootDir } from './repoPaths.mjs'

const require = createRequire(import.meta.url)
const jiti = require('jiti')(import.meta.url, { interopDefault: true })

const utilitiesFormatRoot = path.join(getRepoRootDir(), 'packages', 'utilities', 'src', 'format')

/**
 * @param {string} basename e.g. `webMirrorLogPatterns.ts`
 */
export function loadUtilitiesFormatModule(basename) {
  return jiti(path.join(utilitiesFormatRoot, basename))
}

/**
 * @param {string} relFromUtilitiesSrc e.g. `environment/uniswapMirrorLogoPaths.ts`
 */
export function loadUtilitiesSrcModule(relFromUtilitiesSrc) {
  const utilitiesSrcRoot = path.join(getRepoRootDir(), 'packages', 'utilities', 'src')
  return jiti(path.join(utilitiesSrcRoot, relFromUtilitiesSrc))
}
