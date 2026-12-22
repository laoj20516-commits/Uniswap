import {
  SendCallsParamsSchema,
  SendCallsParamsWireSchema,
} from 'wallet/src/features/dappRequests/types'

const VALID_ADDRESS = '0x1234567890123456789012345678901234567890'

function baseWire(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    version: '2.0.0',
    chainId: '0x1',
    calls: [{ to: VALID_ADDRESS, data: '0x', value: '0x0' }],
    ...overrides,
  }
}

describe('SendCallsParamsWireSchema (EIP-5792 wire)', () => {
  it('should accept hex chainId and a minimal valid call', () => {
    const r = SendCallsParamsWireSchema.safeParse(baseWire())
    expect(r.success).toBe(true)
  })

  it('should accept contract-style call with non-empty data and no to', () => {
    const r = SendCallsParamsWireSchema.safeParse(
      baseWire({
        calls: [{ data: '0x608060' }],
      }),
    )
    expect(r.success).toBe(true)
  })

  it('should reject decimal chainId string', () => {
    const r = SendCallsParamsWireSchema.safeParse(baseWire({ chainId: '1' }))
    expect(r.success).toBe(false)
  })

  it('should reject chainId that is only 0x', () => {
    const r = SendCallsParamsWireSchema.safeParse(baseWire({ chainId: '0x' }))
    expect(r.success).toBe(false)
  })

  it('should reject empty calls array', () => {
    const r = SendCallsParamsWireSchema.safeParse(baseWire({ calls: [] }))
    expect(r.success).toBe(false)
  })

  it('should reject call with neither to nor non-empty data', () => {
    const r = SendCallsParamsWireSchema.safeParse(
      baseWire({
        calls: [{ value: '0x0' }],
      }),
    )
    expect(r.success).toBe(false)
  })

  it('should reject odd-length hex data (incomplete byte)', () => {
    const r = SendCallsParamsWireSchema.safeParse(
      baseWire({
        calls: [{ to: VALID_ADDRESS, data: '0xabc', value: '0x0' }],
      }),
    )
    expect(r.success).toBe(false)
  })

  it('should reject to that is not 20 bytes hex', () => {
    const r = SendCallsParamsWireSchema.safeParse(
      baseWire({
        calls: [{ to: '0x1234', data: '0x', value: '0x0' }],
      }),
    )
    expect(r.success).toBe(false)
  })

  it('should reject value without hex digits after 0x', () => {
    const r = SendCallsParamsWireSchema.safeParse(
      baseWire({
        calls: [{ to: VALID_ADDRESS, data: '0x', value: '0x' }],
      }),
    )
    expect(r.success).toBe(false)
  })

  it('should reject from that is not 20 bytes hex', () => {
    const r = SendCallsParamsWireSchema.safeParse(
      baseWire({
        from: '0x1234',
      }),
    )
    expect(r.success).toBe(false)
  })

  it('should accept optional from when it is a valid 20-byte address', () => {
    const r = SendCallsParamsWireSchema.safeParse(
      baseWire({
        from: VALID_ADDRESS,
      }),
    )
    expect(r.success).toBe(true)
  })
})

describe('SendCallsParamsSchema', () => {
  it('should normalize atomicRequired to true when omitted', () => {
    const wire = baseWire()
    delete (wire as { atomicRequired?: boolean }).atomicRequired
    const r = SendCallsParamsSchema.safeParse(wire)
    expect(r.success).toBe(true)
    if (r.success) {
      expect(r.data.atomicRequired).toBe(true)
    }
  })
})
