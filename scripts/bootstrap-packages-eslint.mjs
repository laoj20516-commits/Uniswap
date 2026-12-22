#!/usr/bin/env node
/**
 * Bootstrap ESLint 8 for packages/* SDK-style workspaces.
 * Idempotent: overwrites .eslintrc.cjs and tsconfig.eslint.json from template.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const sharedPresetPath = path.join(repoRoot, 'config/eslint/sdk-package.eslintrc.cjs')

const ESLINT_DEV_DEPS = {
  eslint: '8.57.1',
  'eslint-config-prettier': '^9.1.0',
  'eslint-plugin-prettier': '^5.0.0',
}

const packages = [
  { dir: 'sdk-core', lint: 'eslint src', include: ['src/**/*.ts'] },
  { dir: 'v3-sdk', lint: 'eslint src', include: ['src/**/*.ts'] },
  { dir: 'router-sdk', lint: 'eslint src', include: ['src/**/*.ts'] },
  { dir: 'permit2-sdk', lint: 'eslint src', include: ['src/**/*.ts'] },
  { dir: 'subgraph-client', lint: 'eslint src codegen.ts', include: ['src/**/*.ts', 'codegen.ts'] },
  { dir: 'subgraph-math', lint: 'eslint src', include: ['src/**/*.ts'] },
  { dir: 'trading-api-route-types', lint: 'eslint src', include: ['src/**/*.ts'] },
  { dir: 'uniswap-data-api-meta-queries', lint: 'eslint src', include: ['src/**/*.ts'] },
  { dir: 'snapshot-gas-cost', lint: 'eslint src', include: ['src/**/*.ts'] },
  {
    dir: 'default-token-list',
    lint: 'eslint src scripts test',
    include: ['src/**/*.ts', 'src/**/*.mjs', 'scripts/**/*.cjs', 'scripts/**/*.mjs', 'test/**/*.cjs'],
    tsExtends: './tsconfig.json',
  },
  {
    dir: 'ethers-lib-utils',
    lint: 'eslint src',
    include: ['src/**/*.ts'],
    createTsconfig: true,
  },
  {
    dir: 'ethers-v6-lib-utils',
    lint: 'eslint src',
    include: ['src/**/*.ts'],
    createTsconfig: true,
  },
]

function writeEslintrc(pkgDir) {
  const relPreset = path.relative(pkgDir, sharedPresetPath).replace(/\\/g, '/')
  const content = `/* eslint-env node */
const shared = require('${relPreset}')

module.exports = {
  ...shared,
  parserOptions: {
    project: './tsconfig.eslint.json',
    tsconfigRootDir: __dirname,
  },
}
`
  fs.writeFileSync(path.join(pkgDir, '.eslintrc.cjs'), content)
}

function writeTsconfigEslint(pkgDir, include, tsExtends = './tsconfig.json') {
  const content = {
    extends: tsExtends,
    compilerOptions: {
      noEmit: true,
      types: ['node', 'jest'],
      rootDir: '.',
    },
    include,
  }
  if (!tsExtends) {
    delete content.extends
  }
  content.exclude = ['dist', 'node_modules', 'cdk.out', 'build', 'coverage']
  fs.writeFileSync(
    path.join(pkgDir, 'tsconfig.eslint.json'),
    `${JSON.stringify(content, null, 2)}\n`,
  )
}

function patchPackageJson(pkgDir, lintScript) {
  const pkgPath = path.join(pkgDir, 'package.json')
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'))
  pkg.scripts = pkg.scripts ?? {}
  pkg.scripts.lint = lintScript
  pkg.devDependencies = pkg.devDependencies ?? {}
  for (const [name, version] of Object.entries(ESLINT_DEV_DEPS)) {
    pkg.devDependencies[name] = version
  }
  fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`)
}

for (const spec of packages) {
  const pkgDir = path.join(repoRoot, 'packages', spec.dir)
  if (!fs.existsSync(pkgDir)) {
    console.warn('skip missing', spec.dir)
    continue
  }

  if (spec.createTsconfig && spec.tsconfigOnly) {
    const tsPath = path.join(pkgDir, 'tsconfig.json')
    if (!fs.existsSync(tsPath)) {
      fs.writeFileSync(tsPath, `${JSON.stringify(spec.tsconfigOnly, null, 2)}\n`)
    }
  } else if (spec.createTsconfig) {
    const tsPath = path.join(pkgDir, 'tsconfig.json')
    if (!fs.existsSync(tsPath)) {
      fs.writeFileSync(
        tsPath,
        `${JSON.stringify(
          {
            compilerOptions: {
              target: 'ES2020',
              module: 'ESNext',
              moduleResolution: 'Node',
              strict: true,
              skipLibCheck: true,
              noEmit: true,
            },
            include: ['src/**/*.ts'],
          },
          null,
          2,
        )}\n`,
      )
    }
  }

  writeEslintrc(pkgDir)
  writeTsconfigEslint(pkgDir, spec.include, spec.tsExtends)
  patchPackageJson(pkgDir, spec.lint)
  console.log('bootstrapped', spec.dir)
}
