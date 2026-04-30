import { getPermit2Address } from 'constants/permit2'
import { usePermit2Builder } from 'hooks/usePermit2Builder'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'

const token = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48' as const
/** viem `isAddress` requires EIP-55 checksum; use canonical Permit2 deployment. */
const spender = getPermit2Address(1)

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
    expect(out.types).toBeDefined()
    expect(out.message.details.token).toMatch(/^0x[a-fA-F0-9]{40}$/)
    expect(out.message.details.amount).toBe(1_000_000n)
    expect(out.message.details.nonce).toBe(0n)
    expect(out.message.spender).toMatch(/^0x[a-fA-F0-9]{40}$/)
    expect(out.message.chainId).toBe(1)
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

  it('should throw INVALID_DEADLINE when deadline is in the past', async () => {
    const { result } = await renderHookAndFlush(() => usePermit2Builder())
    expect(() =>
      result.current({
        chainId: 1,
        token,
        spender,
        amount: 1n,
        nonce: 0n,
        deadline: 1n,
      }),
    ).toThrow('INVALID_DEADLINE')
  })
})
