/**
 * Pure transforms for run-jest.mjs --testPathPattern (Node built-in test runner).
 * Run: node --test config/jest-presets/jest/jestPathPatternTransform.test.mjs
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { transformTestPathPatternForLiteralPaths } from './jestPathPatternTransform.mjs'

describe('transformTestPathPatternForLiteralPaths', () => {
  it('should escape dots so rpcConfig.test matches literal filename segment', () => {
    assert.equal(transformTestPathPatternForLiteralPaths('rpcConfig.test'), 'rpcConfig\\.test')
  })

  it('should escape each branch of |', () => {
    assert.equal(
      transformTestPathPatternForLiteralPaths('rpcConfig.test|applyLocalDataTier'),
      'rpcConfig\\.test|applyLocalDataTier',
    )
  })

  it('should not escape when parentheses denote user regex', () => {
    const raw = '(infuraGasService|tokenLogoResolver|quoteService\\.blockchain|rpc)\\.test'
    assert.equal(transformTestPathPatternForLiteralPaths(raw), raw)
  })

  it('should not escape segment with *', () => {
    assert.equal(transformTestPathPatternForLiteralPaths('foo.*'), 'foo.*')
  })

  it('should escape connectrpc.integration', () => {
    assert.equal(transformTestPathPatternForLiteralPaths('connectrpc.integration'), 'connectrpc\\.integration')
  })

  it('should escape migrations.test.ts path fragments', () => {
    assert.equal(
      transformTestPathPatternForLiteralPaths('src/app/migrations.test.ts'),
      'src/app/migrations\\.test\\.ts',
    )
  })
})
