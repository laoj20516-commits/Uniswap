#!/usr/bin/env node
/* eslint-env node */
const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('path')
const { resolveBareNodeCommand, resolveNodePackageScriptFromRoots } = require('./resolve-node-package-script.cjs')

test('resolveBareNodeCommand resolves craco from monorepo root', () => {
  const repoRoot = path.resolve(__dirname, '..')
  const appsWeb = path.join(repoRoot, 'apps', 'web')
  const result = resolveBareNodeCommand('craco', appsWeb)
  assert.equal(result.resolved, true)
  assert.equal(result.command, process.execPath)
  assert.match(result.args[0], /[\\/]@craco[\\/]craco[\\/]dist[\\/]bin[\\/]craco\.js$/)
})

test('resolveBareNodeCommand leaves unknown commands unchanged', () => {
  const result = resolveBareNodeCommand('totally-unknown-cli-xyz', process.cwd())
  assert.equal(result.resolved, false)
  assert.equal(result.command, 'totally-unknown-cli-xyz')
  assert.deepEqual(result.args, [])
})

test('resolveNodePackageScriptFromRoots finds jest at repo root', () => {
  const repoRoot = path.resolve(__dirname, '..')
  const resolved = resolveNodePackageScriptFromRoots(repoRoot, 'jest', 'bin/jest.js')
  assert.ok(resolved)
  assert.equal(resolved.command, process.execPath)
  assert.match(resolved.args[0], /[\\/]jest[\\/]bin[\\/]jest\.js$/)
})
