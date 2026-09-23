declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const beforeEach: (fn: () => void) => void
declare const afterEach: (fn: () => void) => void
declare const expect: (value: unknown) => {
  toBe: (expected: unknown) => void
  toBeGreaterThan: (expected: number) => void
}

import {
  INTEGRATOR_PORTION_ENV,
  parseIntegratorPortionConfig,
  validateIntegratorPortionEnvForStartup,
} from './integratorPortionEnv.js'

describe('integratorPortionEnv', () => {
  const keys = [
    INTEGRATOR_PORTION_ENV.ENABLED,
    INTEGRATOR_PORTION_ENV.BIPS,
    INTEGRATOR_PORTION_ENV.RECIPIENT,
    INTEGRATOR_PORTION_ENV.STRICT,
  ] as const
  const snapshot: Record<string, string | undefined> = {}

  beforeEach(() => {
    for (const k of keys) {
      snapshot[k] = process.env[k]
    }
  })

  afterEach(() => {
    for (const k of keys) {
      if (snapshot[k] === undefined) {
        delete process.env[k]
      } else {
        process.env[k] = snapshot[k]
      }
    }
  })

  it('parseIntegratorPortionConfig disables fee when recipient is missing', () => {
    process.env[INTEGRATOR_PORTION_ENV.BIPS] = '100'
    delete process.env[INTEGRATOR_PORTION_ENV.RECIPIENT]
    const cfg = parseIntegratorPortionConfig()
    expect(cfg.active).toBe(false)
  })

  it('validateIntegratorPortionEnvForStartup fails in strict mode when bips without recipient', () => {
    process.env[INTEGRATOR_PORTION_ENV.STRICT] = 'true'
    process.env[INTEGRATOR_PORTION_ENV.BIPS] = '50'
    delete process.env[INTEGRATOR_PORTION_ENV.RECIPIENT]
    const v = validateIntegratorPortionEnvForStartup()
    expect(v.ok).toBe(false)
    expect(v.errors.length).toBeGreaterThan(0)
  })

  it('validateIntegratorPortionEnvForStartup passes in strict mode when disabled', () => {
    process.env[INTEGRATOR_PORTION_ENV.STRICT] = 'true'
    process.env[INTEGRATOR_PORTION_ENV.ENABLED] = 'false'
    process.env[INTEGRATOR_PORTION_ENV.BIPS] = '99999'
    delete process.env[INTEGRATOR_PORTION_ENV.RECIPIENT]
    const v = validateIntegratorPortionEnvForStartup()
    expect(v.ok).toBe(true)
  })
})
