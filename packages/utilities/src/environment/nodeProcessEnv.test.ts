import { describe, expect, it, afterEach } from '@jest/globals'
import {
  isNodeDevelopmentEnv,
  isNodeDevelopmentOrTestRuntime,
  isNodeProductionEnv,
  isNodeTestEnv,
  isTruthyProcessEnvFlag,
  readProcessEnvVar,
  setProcessEnvForTests,
} from 'utilities/src/environment/nodeProcessEnv'

describe('nodeProcessEnv', () => {
  const saved: Record<string, string | undefined> = {}

  afterEach(() => {
    for (const key of Object.keys(saved)) {
      setProcessEnvForTests(key, saved[key])
      delete saved[key]
    }
  })

  function withEnv(key: string, value: string | undefined): void {
    if (!(key in saved)) {
      saved[key] = process.env[key]
    }
    setProcessEnvForTests(key, value)
  }

  it('should detect NODE_ENV production / development / test', () => {
    withEnv('NODE_ENV', 'production')
    expect(isNodeProductionEnv()).toBe(true)
    expect(isNodeDevelopmentEnv()).toBe(false)
    expect(isNodeDevelopmentOrTestRuntime()).toBe(false)

    withEnv('NODE_ENV', 'development')
    expect(isNodeDevelopmentEnv()).toBe(true)
    expect(isNodeProductionEnv()).toBe(false)
    expect(isNodeDevelopmentOrTestRuntime()).toBe(true)

    withEnv('NODE_ENV', 'test')
    expect(isNodeTestEnv()).toBe(true)
    expect(isNodeDevelopmentOrTestRuntime()).toBe(true)

    withEnv('NODE_ENV', undefined)
    expect(isNodeDevelopmentOrTestRuntime()).toBe(true)
  })

  it('should read process env vars and truthy flags', () => {
    withEnv('VALIDATE_RESPONSES', 'true')
    expect(readProcessEnvVar('VALIDATE_RESPONSES')).toBe('true')
    expect(isTruthyProcessEnvFlag('VALIDATE_RESPONSES')).toBe(true)

    withEnv('QUOTE_EXPOSE_LOCAL_FIRST_SHORTCUTS', '1')
    expect(isTruthyProcessEnvFlag('QUOTE_EXPOSE_LOCAL_FIRST_SHORTCUTS')).toBe(true)

    withEnv('QUOTE_EXPOSE_LOCAL_FIRST_SHORTCUTS', 'no')
    expect(isTruthyProcessEnvFlag('QUOTE_EXPOSE_LOCAL_FIRST_SHORTCUTS')).toBe(false)
  })
})
