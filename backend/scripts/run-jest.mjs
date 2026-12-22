#!/usr/bin/env node
/**
 * Backend Jest entry — delegates to shared config/jest-presets/jest/run-jest.mjs.
 * See backend/scripts/run-backend-tests.mjs for multi-chunk `yarn test`.
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { runJestCli } from '../../config/jest-presets/jest/run-jest.mjs'
import { jestChildEnv } from './jestChildEnv.mjs'

const backendRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

const result = runJestCli(process.argv.slice(2), {
  packageRoot: backendRoot,
  env: jestChildEnv(),
  maxOldSpaceSize: 8192,
})

process.exit(result.status === null ? 1 : result.status)
