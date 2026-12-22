import { permit2Address } from '@uniswap/permit2-sdk'
import { getPermit2Address, getPermit2AllowanceSpenderAddress } from 'constants/permit2'
import { usePermit2Builder } from 'hooks/usePermit2Builder'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'

const token = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48' as const
/** Classic / connect spender is Universal Router V2_0, not the Permit2 contract. */
const spender = getPermit2AllowanceSpenderAddress(1)

describe('usePermit2Builder', () => {
  it('should return EIP-712 domain, types, and message for valid params', async () => {
    const { result } = await renderHookAndFlush(() => usePermit2Builder())
    const build = result.current
    const out = build({
      chainId: 1,
      token,
      spender,
      amount: 1_000_000n,
      nonce: 0n,
    })
    expect(out.domain).toEqual({
      name: 'Permit2',
      chainId: 1,
      verifyingContract: getPermit2Address(1),
    })
    expect(out.domain.verifyingContract).toBe(getPermit2Address(1))
    expect(getPermit2Address(1).toLowerCase()).toBe(permit2Address(1).toLowerCase())
    expect(out.message.spender).toBe(spender)
    expect(out.types).toBeDefined()
    expect(out.message.details.token).toMatch(/^0x[a-fA-F0-9]{40}$/)
    expect(out.message.details.amount).toBe(1_000_000n)
    expect(out.message.details.nonce).toBe(0n)
    expect(out.message.spender).toMatch(/^0x[a-fA-F0-9]{40}$/)
    expect(out.chainId).toBe(1)
    // Official PermitSingle: chainId is domain-only, not on message
    expect(out.message).not.toHaveProperty('chainId')
  })

  it('should throw INVALID_TOKEN_ADDRESS for bad token', async () => {
    const { result } = await renderHookAndFlush(() => usePermit2Builder())
    expect(() =>
      result.current({
        chainId: 1,
        token: '0xdead' as `0x${string}`,
        spender,
        amount: 1n,
        nonce: 0n,
      }),
    ).toThrow('INVALID_TOKEN_ADDRESS')
  })

  it('should throw INVALID_AMOUNT for non-positive amount', async () => {
    const { result } = await renderHookAndFlush(() => usePermit2Builder())
    expect(() =>
      result.current({
        chainId: 1,
        token,
        spender,
        amount: 0n,
        nonce: 0n,
      }),
    ).toThrow('INVALID_AMOUNT')
  })

  it('should throw INVALID_NONCE for negative nonce', async () => {
    const { result } = await renderHookAndFlush(() => usePermit2Builder())
    expect(() =>
      result.current({
        chainId: 1,
        token,
        spender,
        amount: 1n,
        nonce: -1n,
      }),
    ).toThrow('INVALID_NONCE')
  })

  it('should throw INVALID_DEADLINE when expiration or sigDeadline is in the past', async () => {
    const { result } = await renderHookAndFlush(() => usePermit2Builder())
    expect(() =>
      result.current({
        chainId: 1,
        token,
        spender,
        amount: 1n,
        nonce: 0n,
        expiration: 1n,
        sigDeadline: 1n,
      }),
    ).toThrow('INVALID_DEADLINE')
  })

  it('should use separate expiration and sigDeadline when provided', async () => {
    const { result } = await renderHookAndFlush(() => usePermit2Builder())
    const expiration = BigInt(Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30)
    const sigDeadline = BigInt(Math.floor(Date.now() / 1000) + 60 * 30)
    const out = result.current({
      chainId: 1,
      token,
      spender,
      amount: 1n,
      nonce: 0n,
      expiration,
      sigDeadline,
    })
    expect(out.message.details.expiration).toBe(expiration)
    expect(out.message.sigDeadline).toBe(sigDeadline)
    expect(out.message.sigDeadline).not.toBe(out.message.details.expiration)
  })
})
