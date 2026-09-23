#!/usr/bin/env node
/**
 * Extension Jest entry — shared run-jest.mjs with --testPathPattern dot escaping.
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { runJestCli } from '../../../config/jest-presets/jest/run-jest.mjs'

const extensionRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

const result = runJestCli(process.argv.slice(2), {
  packageRoot: extensionRoot,
})

process.exit(result.status === null ? 1 : result.status)
