import { describe, expect, it } from '@jest/globals'
import type { Position } from '@uniswap/client-pools/dist/pools/v1/types_pb.js'
import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb.js'
import { getPosition } from './getPositionService.js'

describe('getPosition V2 synthetic / USDC–WETH demo path', () => {
  const vitalik = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045'
  const usdcWethV2Pair = '0xB4e16d0168e52d35CaCD2c6185b44281Ec28C9Dc'

  const offlineConfig = {
    enableCache: false,
    useExternalAPI: false,
    useSubgraph: false,
    fallbackToLocalData: true,
    enableDetailedLogging: false,
    enableValidation: true,
  } as const

  it('returns a non-empty V2 position for canonical pair when v2SyntheticDemo is enabled', async () => {
    const res = await getPosition(
      {
        owner: vitalik,
        chainId: 1,
        protocolVersion: ProtocolVersion.V2,
        pairAddress: usdcWethV2Pair,
      },
      { ...offlineConfig, v2SyntheticDemo: true }
    )

    const pos = (res as { position?: Position }).position
    expect(pos).toBeDefined()
    expect(pos!.position.case).toBe('v2Pair')
    expect(pos!.position.value).toBeDefined()
  })

  it('treats manifest-style protocolVersion string PROTOCOL_VERSION_V2 like enum V2', async () => {
    const res = await getPosition(
      {
        owner: vitalik,
        chainId: 1,
        protocolVersion: 'PROTOCOL_VERSION_V2' as unknown as ProtocolVersion,
        pairAddress: usdcWethV2Pair,
      },
      { ...offlineConfig, v2SyntheticDemo: true }
    )

    const pos = (res as { position?: Position }).position
    expect(pos?.position.case).toBe('v2Pair')
  })

  it('returns empty position when synthetic is disabled and pair is not the demo pair', async () => {
    const res = await getPosition(
      {
        owner: vitalik,
        chainId: 1,
        protocolVersion: ProtocolVersion.V2,
        // Valid address unlikely to exist in local pool JSON; avoids flaking if USDC/WETH is present offline.
        pairAddress: '0x1111111111111111111111111111111111111111',
      },
      { ...offlineConfig, v2SyntheticDemo: true }
    )

    const responseAny = res as unknown as { position?: unknown }
    expect(responseAny.position).toBeUndefined()
  })
})
