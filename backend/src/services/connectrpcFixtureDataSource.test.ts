import { describe, expect, it } from '@jest/globals'
import {
  GetPairRequest,
  GetPoolRequest,
} from '@uniswap/client-pools/dist/pools/v1/api_pb.js'
import { readPoolsUnaryFixture } from './connectrpcFixtureDataSource.js'

describe('connectrpcFixtureDataSource pools hash compatibility', () => {
  it('matches generated GetPair fixture basename hash', () => {
    process.env.CONNECT_RPC_USE_GENERATED_FIXTURES = 'true'
    const wire = new GetPairRequest({
      chainId: 1,
      pairAddress: '0xB4e16d0168e52d35CaCD2c6185b44281Ec28C9Dc',
    }).toJson() as Record<string, unknown>

    const fixture = readPoolsUnaryFixture('GetPair', wire)
    expect(fixture).toBeTruthy()
  })

  it('matches generated GetPool fixture basename hash', () => {
    process.env.CONNECT_RPC_USE_GENERATED_FIXTURES = 'true'
    const wire = new GetPoolRequest({
      chainId: 1,
      poolId: '0x8ad599c3a0ff1de082011efddc58f1908eb6e6d8',
      protocolVersion: 2,
    }).toJson() as Record<string, unknown>

    const fixture = readPoolsUnaryFixture('GetPool', wire)
    expect(fixture).toBeTruthy()
  })

  it('matches generated ListPools fixture basename hash', () => {
    process.env.CONNECT_RPC_USE_GENERATED_FIXTURES = 'true'
    const wire = {
      chainId: 1,
      token0: '0xA0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      token1: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
      protocolVersions: ['PROTOCOL_VERSION_V2', 'PROTOCOL_VERSION_V3'],
    } as Record<string, unknown>

    const fixture = readPoolsUnaryFixture('ListPools', wire)
    expect(fixture).toBeTruthy()
  })
})

