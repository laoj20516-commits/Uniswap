declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const beforeEach: (fn: () => void) => void
declare const afterEach: (fn: () => void) => void
declare const expect: (value: unknown) => {
  toBe: (expected: unknown) => void
  toEqual: (expected: unknown) => void
}

import {
  buildClassicAggregatedOutputs,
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

  it('should build aggregatedOutputs with swapper net + fee rows for EXACT_INPUT', () => {
    const rows = buildClassicAggregatedOutputs({
      tokenOut: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
      outputAmountRaw: '1000000',
      swapper: '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
      portionBips: 25,
      portionAmount: '2500',
      portionRecipient: '0x1111111111111111111111111111111111111111',
      tradeType: 'EXACT_INPUT',
      slippagePercent: 0.5,
    })
    expect(rows.length).toBe(2)
    expect(rows[0]?.amount).toBe('997500')
    expect(rows[0]?.bps).toBe(9975)
    expect(rows[0]?.recipient).toBe('0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f')
    expect(rows[0]?.minAmount).toBe('992512')
    expect(rows[1]?.bps).toBe(25)
    expect(rows[1]?.amount).toBe('2500')
    expect(rows[1]?.recipient).toBe('0x1111111111111111111111111111111111111111')
    expect(rows[1]?.minAmount).toBe('2500')
  })

  it('should keep requested out on swapper row for EXACT_OUTPUT with fee', () => {
    const rows = buildClassicAggregatedOutputs({
      tokenOut: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
      outputAmountRaw: '1000000',
      swapper: '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
      portionBips: 25,
      portionAmount: '2500',
      portionRecipient: '0x1111111111111111111111111111111111111111',
      tradeType: 'EXACT_OUTPUT',
      slippagePercent: 0,
    })
    expect(rows.length).toBe(2)
    expect(rows[0]?.amount).toBe('1000000')
    expect(rows[1]?.amount).toBe('2500')
  })

  it('should omit fee row when portion is zero', () => {
    const rows = buildClassicAggregatedOutputs({
      tokenOut: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
      outputAmountRaw: '1000000',
      swapper: '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
      portionBips: 0,
      portionAmount: '0',
      portionRecipient: DEFAULT_CLASSIC_PORTION_RECIPIENT_ZERO_FEE,
    })
    expect(rows.length).toBe(1)
    expect(rows[0]?.bps).toBe(10000)
    expect(rows[0]?.recipient).toBe('0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f')
    expect(rows[0]?.minAmount).toBe('1000000')
  })

  it('should not emit incomplete rows when swapper missing; uses fallback without fee', () => {
    const rows = buildClassicAggregatedOutputs({
      tokenOut: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
      outputAmountRaw: '1000000',
      swapper: undefined,
      fallbackSwapper: '0xAAAA44272dc658575Ba38f43C438447dDED45358',
      portionBips: 25,
      portionAmount: '2500',
      portionRecipient: '0x1111111111111111111111111111111111111111',
    })
    expect(rows.length).toBe(1)
    expect(rows[0]?.recipient).toBe('0xAAAA44272dc658575Ba38f43C438447dDED45358')
    expect(rows[0]?.bps).toBe(10000)
    expect(rows[0]?.amount).toBe('1000000')
  })

  it('should return empty array when neither swapper nor fallback is valid', () => {
    const rows = buildClassicAggregatedOutputs({
      tokenOut: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
      outputAmountRaw: '1000000',
      swapper: 'not-an-address',
      portionBips: 0,
      portionAmount: '0',
      portionRecipient: DEFAULT_CLASSIC_PORTION_RECIPIENT_ZERO_FEE,
    })
    expect(rows).toEqual([])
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
