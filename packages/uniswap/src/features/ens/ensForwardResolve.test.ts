jest.mock('viem/ens', () => ({
  normalize: jest.fn((name: string) => `norm(${name})`),
}))

jest.mock('uniswap/src/features/ens/ensUniversalResolverAddr', () => ({
  getEnsAddrDecodedHex: jest.fn(),
}))

jest.mock('uniswap/src/features/ens/createEnsPublicClient', () => ({
  createMainnetEnsPublicClient: jest.fn(() => ({})),
}))

import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { createMainnetEnsPublicClient } from 'uniswap/src/features/ens/createEnsPublicClient'
import { resolveEnsNameToChainAddress } from 'uniswap/src/features/ens/ensForwardResolve'
import { getEnsAddrDecodedHex } from 'uniswap/src/features/ens/ensUniversalResolverAddr'
import type { Hex } from 'viem'
import { normalize } from 'viem/ens'

function h(hex: string): Hex {
  return hex as Hex
}

describe('resolveEnsNameToChainAddress', () => {
  const mockClient = {}

  beforeEach(() => {
    jest.mocked(getEnsAddrDecodedHex).mockReset()
    jest.mocked(normalize).mockImplementation((name: string) => `norm(${name})`)
    jest.mocked(createMainnetEnsPublicClient).mockReturnValue(mockClient as never)
  })

  it('should call getEnsAddrDecodedHex without coinType on Mainnet and return raw hex', async () => {
    jest
      .mocked(getEnsAddrDecodedHex)
      .mockResolvedValue(h('0x0000000000000000000000000000000000000001'))

    const result = await resolveEnsNameToChainAddress('alice.eth', UniverseChainId.Mainnet)

    expect(result).toBe('0x0000000000000000000000000000000000000001')
    expect(normalize).toHaveBeenCalledWith('alice.eth')
    expect(getEnsAddrDecodedHex).toHaveBeenCalledTimes(1)
    expect(getEnsAddrDecodedHex).toHaveBeenCalledWith(mockClient, { name: 'norm(alice.eth)' })
  })

  it('should pass ENSIP-11 coinType for Base', async () => {
    jest
      .mocked(getEnsAddrDecodedHex)
      .mockResolvedValue(h('0x0000000000000000000000000000000000000002'))

    await resolveEnsNameToChainAddress('bob.eth', UniverseChainId.Base)

    expect(getEnsAddrDecodedHex).toHaveBeenCalledWith(mockClient, {
      name: 'norm(bob.eth)',
      coinType: 2147492101,
    })
  })

  it('should pass coinType 501 for Solana and return Base58 pubkey', async () => {
    const thirtyTwoZeros = h(`0x${'00'.repeat(32)}`)
    jest.mocked(getEnsAddrDecodedHex).mockResolvedValue(thirtyTwoZeros)

    const result = await resolveEnsNameToChainAddress('sol.eth', UniverseChainId.Solana)

    expect(result).toBe('11111111111111111111111111111111')
    expect(getEnsAddrDecodedHex).toHaveBeenCalledWith(mockClient, {
      name: 'norm(sol.eth)',
      coinType: 501,
    })
  })

  it('should return null when createMainnetEnsPublicClient returns null', async () => {
    jest.mocked(createMainnetEnsPublicClient).mockReturnValue(null)
    jest
      .mocked(getEnsAddrDecodedHex)
      .mockResolvedValue(h('0x0000000000000000000000000000000000000001'))

    await expect(resolveEnsNameToChainAddress('x.eth', UniverseChainId.Mainnet)).resolves.toBeNull()
    expect(getEnsAddrDecodedHex).not.toHaveBeenCalled()
  })

  it('should return null when getEnsAddrDecodedHex resolves to null', async () => {
    jest.mocked(getEnsAddrDecodedHex).mockResolvedValue(null)

    await expect(
      resolveEnsNameToChainAddress('missing.eth', UniverseChainId.Mainnet),
    ).resolves.toBeNull()
  })

  it('should return null when getEnsAddrDecodedHex throws', async () => {
    jest.mocked(getEnsAddrDecodedHex).mockRejectedValue(new Error('rpc'))

    await expect(resolveEnsNameToChainAddress('x.eth', UniverseChainId.Mainnet)).resolves.toBeNull()
  })
})
