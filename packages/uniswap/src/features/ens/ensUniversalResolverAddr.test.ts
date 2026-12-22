jest.mock('viem/ens', () => ({
  getEnsAddress: jest.fn(),
}))

import { getEnsAddrDecodedHex } from 'uniswap/src/features/ens/ensUniversalResolverAddr'
import type { Hex } from 'viem'
import { getEnsAddress } from 'viem/ens'

function h(hex: string): Hex {
  return hex as Hex
}

describe('getEnsAddrDecodedHex', () => {
  const client = {} as Parameters<typeof getEnsAddrDecodedHex>[0]

  beforeEach(() => {
    jest.mocked(getEnsAddress).mockReset()
  })

  it('should return null when viem returns null', async () => {
    jest.mocked(getEnsAddress).mockResolvedValue(null)

    await expect(getEnsAddrDecodedHex(client, { name: 'x.eth' })).resolves.toBeNull()
  })

  it('should widen default addr to Hex (20-byte EVM)', async () => {
    jest
      .mocked(getEnsAddress)
      .mockResolvedValue('0x0000000000000000000000000000000000000001' as never)

    await expect(getEnsAddrDecodedHex(client, { name: 'a.eth' })).resolves.toBe(
      '0x0000000000000000000000000000000000000001',
    )
    expect(getEnsAddress).toHaveBeenCalledWith(client, { name: 'a.eth' })
  })

  it('should widen multichain bytes to Hex (e.g. 32-byte Solana record)', async () => {
    const thirtyTwo = h(`0x${'00'.repeat(32)}`)
    jest.mocked(getEnsAddress).mockResolvedValue(thirtyTwo as never)

    const out = await getEnsAddrDecodedHex(client, { name: 's.eth', coinType: 501 })
    expect(out).toBe(thirtyTwo)
    expect(getEnsAddress).toHaveBeenCalledWith(client, { name: 's.eth', coinType: 501 })
  })
})
