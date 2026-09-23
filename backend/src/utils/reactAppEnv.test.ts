import { afterEach, describe, expect, it } from '@jest/globals'

import { readEnvWithReactAppFallback, readReactAppEnvTrimmed } from './reactAppEnv.js'

describe('reactAppEnv', () => {
  const env = process.env

  afterEach(() => {
    process.env = env
  })

  it('should read REACT_APP_* via access layer', () => {
    process.env.REACT_APP_TEST_READ = 'from-process'
    expect(readReactAppEnvTrimmed('REACT_APP_TEST_READ')).toBe('from-process')
    delete process.env.REACT_APP_TEST_READ
  })

  it('should prefer server key over REACT_APP fallback', () => {
    process.env.QUICKNODE_ENDPOINT_NAME = 'server-name'
    process.env.REACT_APP_QUICKNODE_ENDPOINT_NAME = 'react-name'
    expect(readEnvWithReactAppFallback('QUICKNODE_ENDPOINT_NAME', 'REACT_APP_QUICKNODE_ENDPOINT_NAME')).toBe(
      'server-name',
    )
    delete process.env.QUICKNODE_ENDPOINT_NAME
    delete process.env.REACT_APP_QUICKNODE_ENDPOINT_NAME
  })

  it('should fall back to REACT_APP when server key unset', () => {
    delete process.env.QUICKNODE_ENDPOINT_NAME
    process.env.REACT_APP_QUICKNODE_ENDPOINT_NAME = 'react-only'
    expect(readEnvWithReactAppFallback('QUICKNODE_ENDPOINT_NAME', 'REACT_APP_QUICKNODE_ENDPOINT_NAME')).toBe(
      'react-only',
    )
    delete process.env.REACT_APP_QUICKNODE_ENDPOINT_NAME
  })
})
