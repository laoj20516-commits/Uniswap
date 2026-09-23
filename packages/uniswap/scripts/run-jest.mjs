#!/usr/bin/env node
/**
 * Uniswap package Jest entry — shared run-jest.mjs + default AUTO_ANVIL=0 (no fork auto-start).
 *
 * @see packages/uniswap/TESTING.md
 * Portfolio on-chain integration (AUTO_ANVIL=1): yarn test:portfolio-anvil
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { runJestCli } from '../../../config/jest-presets/jest/run-jest.mjs'

if (process.env.AUTO_ANVIL === undefined) {
  process.env.AUTO_ANVIL = '0'
}

const uniswapRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

const result = runJestCli(process.argv.slice(2), {
  packageRoot: uniswapRoot,
})

process.exit(result.status === null ? 1 : result.status)
