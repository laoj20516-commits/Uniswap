declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const beforeEach: (fn: () => void) => void
declare const afterEach: (fn: () => void) => void
declare const expect: (value: unknown) => {
  toBe: (expected: unknown) => void
}

import {
  computeClassicPortionFields,
  DEFAULT_CLASSIC_PORTION_RECIPIENT_ZERO_FEE,
  INTEGRATOR_PORTION_ENV,
  parseIntegratorPortionConfig,
  validateIntegratorPortionEnvForStartup,
} from './quoteService.portion.js'

describe('quoteService.portion', () => {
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

  it('returns zero-fee sentinel when env fee is not set', () => {
    delete process.env[INTEGRATOR_PORTION_ENV.BIPS]
    delete process.env[INTEGRATOR_PORTION_ENV.RECIPIENT]
    delete process.env[INTEGRATOR_PORTION_ENV.ENABLED]
    const r = computeClassicPortionFields('1000000000000000000', 18)
    expect(r.portionBips).toBe(0)
    expect(r.portionAmount).toBe('0')
    expect(r.portionRecipient).toBe(DEFAULT_CLASSIC_PORTION_RECIPIENT_ZERO_FEE)
    expect(r.portionAmountDecimals).toBe('18')
  })

  it('computes portion from quoted output when bps and recipient are set', () => {
    delete process.env[INTEGRATOR_PORTION_ENV.ENABLED]
    process.env[INTEGRATOR_PORTION_ENV.BIPS] = '25'
    process.env[INTEGRATOR_PORTION_ENV.RECIPIENT] =
      '0x1111111111111111111111111111111111111111'
    const r = computeClassicPortionFields('1000000000000000000', 18)
    expect(r.portionBips).toBe(25)
    expect(r.portionAmount).toBe('2500000000000000')
    expect(r.portionRecipient).toBe('0x1111111111111111111111111111111111111111')
  })

  it('ignores fee when recipient is missing', () => {
    process.env[INTEGRATOR_PORTION_ENV.BIPS] = '100'
    delete process.env[INTEGRATOR_PORTION_ENV.RECIPIENT]
    const r = computeClassicPortionFields('1000000', 6)
    expect(r.portionBips).toBe(0)
    expect(r.portionAmount).toBe('0')
  })

  it('INTEGRATOR_PORTION_ENABLED=false disables fee even when bips and recipient set', () => {
    process.env[INTEGRATOR_PORTION_ENV.ENABLED] = 'false'
    process.env[INTEGRATOR_PORTION_ENV.BIPS] = '100'
    process.env[INTEGRATOR_PORTION_ENV.RECIPIENT] =
      '0x2222222222222222222222222222222222222222'
    const cfg = parseIntegratorPortionConfig()
    expect(cfg.active).toBe(false)
    const r = computeClassicPortionFields('1000000000000000000', 18)
    expect(r.portionBips).toBe(0)
  })

  it('validateIntegratorPortionEnvForStartup fails in strict mode when bips without recipient', () => {
    process.env[INTEGRATOR_PORTION_ENV.STRICT] = 'true'
    process.env[INTEGRATOR_PORTION_ENV.BIPS] = '50'
    delete process.env[INTEGRATOR_PORTION_ENV.RECIPIENT]
    const v = validateIntegratorPortionEnvForStartup()
    expect(v.ok).toBe(false)
    expect(v.errors.length).toBe(1)
  })

  it('validateIntegratorPortionEnvForStartup passes in strict mode when disabled', () => {
    process.env[INTEGRATOR_PORTION_ENV.STRICT] = 'true'
    process.env[INTEGRATOR_PORTION_ENV.ENABLED] = 'false'
    process.env[INTEGRATOR_PORTION_ENV.BIPS] = '50'
    delete process.env[INTEGRATOR_PORTION_ENV.RECIPIENT]
    const v = validateIntegratorPortionEnvForStartup()
    expect(v.ok).toBe(true)
  })
})
