#!/usr/bin/env node
/**
 * Production guard: @uniswap/client-* ship ESM dist without package.json "type":"module".
 * Without Yarn patches, tsx (backend `dev:simple` / Debug Server) fails named imports
 * (FeeData, GetPairResponse, …). Run after `yarn install`.
 *
 * Usage (repo root): node scripts/verify-uniswap-client-esm-patches.mjs
 */
import { createRequire } from 'node:module'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '..')
const require = createRequire(path.join(repoRoot, 'package.json'))

const PACKAGES = [
  {
    name: '@uniswap/client-search',
    importPath: '@uniswap/client-search/dist/search/v1/api_pb.js',
    exports: ['FeeData', 'SearchTokensResponse', 'Token'],
  },
  {
    name: '@uniswap/client-pools',
    importPath: '@uniswap/client-pools/dist/pools/v1/api_pb.js',
    exports: ['GetPairResponse'],
  },
  {
    name: '@uniswap/client-explore',
    importPath: '@uniswap/client-explore/dist/uniswap/explore/v1/service_pb.js',
    exports: null, // assert package type only + module loads
  },
  {
    name: '@uniswap/client-embeddedwallet',
    importPath: '@uniswap/client-embeddedwallet/dist/uniswap/embeddedwallet/v1/service_pb.js',
    exports: null,
  },
]

const failures = []

for (const pkg of PACKAGES) {
  let pkgJsonPath
  try {
    pkgJsonPath = require.resolve(`${pkg.name}/package.json`)
  } catch (e) {
    failures.push(`${pkg.name}: not installed (${e.message})`)
    continue
  }
  const meta = require(pkgJsonPath)
  if (meta.type !== 'module') {
    failures.push(`${pkg.name}: package.json type=${JSON.stringify(meta.type)} (expected "module"; apply Yarn patch)`)
  }
}

const tsxCli = path.join(repoRoot, 'node_modules/tsx/dist/cli.mjs')
const smokeTs = `
import { FeeData } from '@uniswap/client-search/dist/search/v1/api_pb.js'
import { GetPairResponse } from '@uniswap/client-pools/dist/pools/v1/api_pb.js'
import * as explore from '@uniswap/client-explore/dist/uniswap/explore/v1/service_pb.js'
import * as ew from '@uniswap/client-embeddedwallet/dist/uniswap/embeddedwallet/v1/service_pb.js'
if (typeof FeeData !== 'function') throw new Error('FeeData missing')
if (typeof GetPairResponse !== 'function') throw new Error('GetPairResponse missing')
if (!explore || typeof explore !== 'object') throw new Error('client-explore failed to load')
if (!ew || typeof ew !== 'object') throw new Error('client-embeddedwallet failed to load')
console.log('UNISWAP_CLIENT_ESM_OK')
`

const r = spawnSync(process.execPath, [tsxCli, '-e', smokeTs], {
  cwd: path.join(repoRoot, 'backend'),
  encoding: 'utf8',
  env: { ...process.env, NODE_ENV: 'development' },
})

if (r.status !== 0 || !String(r.stdout + r.stderr).includes('UNISWAP_CLIENT_ESM_OK')) {
  failures.push(
    `tsx named-import smoke failed (exit=${r.status}):\n${r.stdout || ''}\n${r.stderr || ''}`,
  )
}

if (failures.length) {
  console.error('verify-uniswap-client-esm-patches FAILED:')
  for (const f of failures) console.error(' -', f)
  process.exit(1)
}

console.log('verify-uniswap-client-esm-patches: OK (type:module + tsx named imports)')
