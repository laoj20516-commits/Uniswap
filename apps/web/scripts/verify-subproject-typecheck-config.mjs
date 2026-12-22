#!/usr/bin/env node

import fs from 'fs'
import path from 'path'
import { getRepoRootDir } from './utils/repoPaths.mjs'

const repoRoot = getRepoRootDir()
const webRoot = path.join(repoRoot, 'apps', 'web')

const cypressTsconfigPath = path.join(webRoot, 'cypress', 'tsconfig.json')
const functionsTsconfigPath = path.join(webRoot, 'functions', 'tsconfig.json')

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'))
}

function includesAll(actual, required, label, errors) {
  for (const expected of required) {
    if (!actual.includes(expected)) {
      errors.push(`${label} missing required entry: ${expected}`)
    }
  }
}

function includesNone(actual, banned, label, errors) {
  for (const forbidden of banned) {
    if (actual.includes(forbidden)) {
      errors.push(`${label} contains forbidden entry: ${forbidden}`)
    }
  }
}

function hasPathMapping(paths, key, expected, label, errors) {
  const actual = paths?.[key]
  if (!Array.isArray(actual) || actual.length !== 1 || actual[0] !== expected) {
    errors.push(`${label} paths["${key}"] must be exactly ["${expected}"]`)
  }
}

function verifyCypressTsconfig(errors) {
  const cfg = readJson(cypressTsconfigPath)
  if (cfg.extends !== '../../../config/tsconfig/web.json') {
    errors.push(
      'cypress/tsconfig.json extends must be "../../../config/tsconfig/web.json" to avoid web root test globals pollution',
    )
  }
  if (cfg.compilerOptions?.baseUrl !== '../src') {
    errors.push('cypress/tsconfig.json compilerOptions.baseUrl must be "../src"')
  }
  if (cfg.compilerOptions?.preserveSymlinks !== false) {
    errors.push('cypress/tsconfig.json compilerOptions.preserveSymlinks must be false')
  }
  if (cfg.compilerOptions?.noUncheckedIndexedAccess !== false) {
    errors.push('cypress/tsconfig.json compilerOptions.noUncheckedIndexedAccess must be false')
  }
  const includes = Array.isArray(cfg.include) ? cfg.include : []
  const excludes = Array.isArray(cfg.exclude) ? cfg.exclude : []
  const paths = cfg.compilerOptions?.paths ?? {}

  includesAll(
    includes,
    [
      '**/*.ts',
      '**/*.d.ts',
      '../src/state/routing/tradeTypeUtils.ts',
      '../src/state/user/reducer.ts',
      '../src/state/user/types.ts',
    ],
    'cypress/tsconfig.json include',
    errors,
  )

  const hasRoutingTypesInclude = includes.includes('../src/state/routing/types.ts')
  const routingTypesPath = paths['state/routing/types']
  const hasRoutingTypesStub =
    Array.isArray(routingTypesPath) &&
    routingTypesPath.length === 1 &&
    routingTypesPath[0] === '../cypress/types/uraQuoteResponseStub.ts'
  if (!hasRoutingTypesInclude && !hasRoutingTypesStub) {
    errors.push(
      'cypress/tsconfig.json must include ../src/state/routing/types.ts or path-map state/routing/types → ../cypress/types/uraQuoteResponseStub.ts',
    )
  }

  includesNone(
    includes,
    ['../src/**/*.ts', '../src/**/*.tsx', '../src/**'],
    'cypress/tsconfig.json include',
    errors,
  )

  includesAll(
    excludes,
    ['../src/**/*.test.ts', '../src/**/*.integration.test.ts'],
    'cypress/tsconfig.json exclude',
    errors,
  )

  hasPathMapping(
    paths,
    'uniswap/src/*',
    '../../../packages/uniswap/src/*',
    'cypress/tsconfig.json',
    errors,
  )
  hasPathMapping(
    paths,
    'utilities/src/*',
    '../../../packages/utilities/src/*',
    'cypress/tsconfig.json',
    errors,
  )
}

function verifyFunctionsTsconfig(errors) {
  const cfg = readJson(functionsTsconfigPath)
  if (cfg.extends !== '../../../config/tsconfig/web.json') {
    errors.push(
      'functions/tsconfig.json extends must be "../../../config/tsconfig/web.json" to align with cypress and avoid web root-only overrides',
    )
  }
  if (cfg.compilerOptions?.baseUrl !== '../src') {
    errors.push('functions/tsconfig.json compilerOptions.baseUrl must be "../src"')
  }
  if (cfg.compilerOptions?.preserveSymlinks !== false) {
    errors.push('functions/tsconfig.json compilerOptions.preserveSymlinks must be false')
  }
  if (cfg.compilerOptions?.noUncheckedIndexedAccess !== false) {
    errors.push('functions/tsconfig.json compilerOptions.noUncheckedIndexedAccess must be false')
  }
  if (cfg.compilerOptions?.noEmit !== true) {
    errors.push('functions/tsconfig.json compilerOptions.noEmit must be true (typecheck-only subproject)')
  }
  if (cfg.compilerOptions?.composite !== false) {
    errors.push('functions/tsconfig.json compilerOptions.composite must be false')
  }
  if (cfg.compilerOptions?.incremental !== false) {
    errors.push('functions/tsconfig.json compilerOptions.incremental must be false')
  }
  if (cfg.compilerOptions?.sourceMap !== false) {
    errors.push('functions/tsconfig.json compilerOptions.sourceMap must be false')
  }
  if (cfg.compilerOptions?.target !== 'ESNext') {
    errors.push('functions/tsconfig.json compilerOptions.target must be "ESNext"')
  }
  if (cfg.compilerOptions?.moduleResolution !== 'node') {
    errors.push('functions/tsconfig.json compilerOptions.moduleResolution must be "node"')
  }
  const types = cfg.compilerOptions?.types
  const expectedTypes = ['jest', 'node', 'react', 'react-dom', '@cloudflare/workers-types']
  if (!Array.isArray(types) || types.length !== expectedTypes.length) {
    errors.push(
      `functions/tsconfig.json compilerOptions.types must be exactly [${expectedTypes.map((t) => `"${t}"`).join(', ')}]`,
    )
  } else {
    for (let i = 0; i < expectedTypes.length; i++) {
      if (types[i] !== expectedTypes[i]) {
        errors.push(
          `functions/tsconfig.json compilerOptions.types must be exactly [${expectedTypes.map((t) => `"${t}"`).join(', ')}]`,
        )
        break
      }
    }
  }
  const includes = Array.isArray(cfg.include) ? cfg.include : []
  const excludes = Array.isArray(cfg.exclude) ? cfg.exclude : []
  const paths = cfg.compilerOptions?.paths ?? {}

  includesAll(
    includes,
    ['**/*.ts', '**/*.tsx', '../src/pages/paths.ts', '../src/shared-cloud/**/*.ts', '../src/constants/tokens.ts'],
    'functions/tsconfig.json include',
    errors,
  )

  includesNone(
    includes,
    ['../src/**/*.ts', '../src/**/*.tsx', '../src/**'],
    'functions/tsconfig.json include',
    errors,
  )

  includesAll(
    excludes,
    [
      'utils/proxyToBackend.ts',
      'utils/proxyToBackend.test.ts',
      'utils/emitPagesFunctionsE2e.ts',
      '_middleware.ts',
      '_middleware.test.ts',
      'setupAfterEnv.ts',
    ],
    'functions/tsconfig.json exclude',
    errors,
  )

  hasPathMapping(
    paths,
    'uniswap/src/*',
    '../../../packages/uniswap/src/*',
    'functions/tsconfig.json',
    errors,
  )
  hasPathMapping(
    paths,
    'utilities/src/*',
    '../../../packages/utilities/src/*',
    'functions/tsconfig.json',
    errors,
  )

  const workersCfg = readJson(path.join(webRoot, 'functions', 'tsconfig.workers.json'))
  const workersTypes = workersCfg.compilerOptions?.types
  const expectedWorkersTypes = ['@cloudflare/workers-types', 'jest']
  if (!Array.isArray(workersTypes) || workersTypes.length !== expectedWorkersTypes.length) {
    errors.push(
      `functions/tsconfig.workers.json compilerOptions.types must be exactly [${expectedWorkersTypes.map((t) => `"${t}"`).join(', ')}]`,
    )
  } else {
    for (let i = 0; i < expectedWorkersTypes.length; i++) {
      if (workersTypes[i] !== expectedWorkersTypes[i]) {
        errors.push(
          `functions/tsconfig.workers.json compilerOptions.types must be exactly [${expectedWorkersTypes.map((t) => `"${t}"`).join(', ')}]`,
        )
        break
      }
    }
  }
  if (!Array.isArray(workersCfg.compilerOptions?.lib) || workersCfg.compilerOptions.lib[0] !== 'ESNext') {
    errors.push('functions/tsconfig.workers.json compilerOptions.lib must be ["ESNext"]')
  }
  includesAll(
    Array.isArray(workersCfg.include) ? workersCfg.include : [],
    ['utils/proxyToBackend.ts', '_middleware.ts'],
    'functions/tsconfig.workers.json include',
    errors,
  )

  const utilsCfg = readJson(path.join(webRoot, 'functions', 'utils', 'tsconfig.json'))
  if (!Array.isArray(utilsCfg.compilerOptions?.types) || utilsCfg.compilerOptions.types[0] !== '@cloudflare/workers-types') {
    errors.push(
      'functions/utils/tsconfig.json compilerOptions.types[0] must be "@cloudflare/workers-types" (IDE nearest config for proxyToBackend.ts)',
    )
  }
  if (!Array.isArray(utilsCfg.compilerOptions?.lib) || utilsCfg.compilerOptions.lib[0] !== 'ESNext') {
    errors.push('functions/utils/tsconfig.json compilerOptions.lib must be ["ESNext"]')
  }
  includesAll(
    Array.isArray(utilsCfg.include) ? utilsCfg.include : [],
    ['proxyToBackend.ts'],
    'functions/utils/tsconfig.json include',
    errors,
  )
}

function main() {
  const errors = []

  verifyCypressTsconfig(errors)
  verifyFunctionsTsconfig(errors)

  if (errors.length > 0) {
    console.error('[verify-subproject-typecheck-config] failed:')
    for (const err of errors) {
      console.error(`- ${err}`)
    }
    process.exit(1)
  }

  console.log('[verify-subproject-typecheck-config] ok')
}

main()

