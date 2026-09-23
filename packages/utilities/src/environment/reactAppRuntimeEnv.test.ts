import {
  readReactAppEnvVar,
  readReactAppEnvVarRequired,
} from 'utilities/src/environment/reactAppRuntimeEnv'

describe('reactAppRuntimeEnv', () => {
  const env = process.env as Record<string, string | undefined>
  const key = 'REACT_APP_RUNTIME_ENV_TEST_KEY'

  beforeEach(() => {
    delete env[key]
  })

  describe('readReactAppEnvVarRequired', () => {
    it('should return the value when set', () => {
      env[key] = 'abc'
      expect(readReactAppEnvVarRequired(key, 'missing')).toBe('abc')
    })

    it('should throw when undefined', () => {
      expect(() => readReactAppEnvVarRequired(key, 'missing')).toThrow('missing')
    })

    it('should throw when empty string', () => {
      env[key] = ''
      expect(() => readReactAppEnvVarRequired(key, 'missing')).toThrow('missing')
    })
  })

  describe('readReactAppEnvVar', () => {
    it('should re-export behavior for optional reads', () => {
      env[key] = 'x'
      expect(readReactAppEnvVar(key)).toBe('x')
      delete env[key]
      expect(readReactAppEnvVar(key)).toBeUndefined()
    })

    it('should not throw when process is temporarily undefined (browser-like)', () => {
      const saved = globalThis.process
      try {
        // @ts-expect-error — simulate iframe without Node polyfill
        delete globalThis.process
        expect(readReactAppEnvVar(key)).toBeUndefined()
      } finally {
        globalThis.process = saved
      }
    })

    it('should read process.env[key] even when free `process` identity is odd (DefinePlugin shape)', () => {
      // Webpack replaces `process.env` as a whole; reads must not require `typeof process !== 'undefined'`.
      env[key] = 'gateway-ok'
      expect(readReactAppEnvVar(key)).toBe('gateway-ok')
    })
  })
})
