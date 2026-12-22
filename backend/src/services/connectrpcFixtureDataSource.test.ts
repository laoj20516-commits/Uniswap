import { describe, expect, it } from '@jest/globals'
import {
  GetPairRequest,
  GetPositionRequest,
  GetPoolRequest,
  GetRewardsRequest,
  ListPositionsRequest,
} from '@uniswap/client-pools/dist/pools/v1/api_pb.js'
import { SearchTokensRequest } from '@uniswap/client-search/dist/search/v1/api_pb.js'
import { readChainScopedFixture, readPoolsUnaryFixture } from './connectrpcFixtureDataSource.js'

describe('connectrpcFixtureDataSource fixture compatibility', () => {
  it('matches generated ExploreStats chain-scoped fixture', () => {
    process.env.CONNECT_RPC_USE_GENERATED_FIXTURES = 'true'
    const fixture = readChainScopedFixture('ExploreStats', '1')
    expect(fixture).toBeTruthy()
  })

  it('matches generated ProtocolStats chain-scoped fixture', () => {
    process.env.CONNECT_RPC_USE_GENERATED_FIXTURES = 'true'
    const fixture = readChainScopedFixture('ProtocolStats', '1')
    expect(fixture).toBeTruthy()
  })

  it('matches generated TokenRankings chain-scoped fixture', () => {
    process.env.CONNECT_RPC_USE_GENERATED_FIXTURES = 'true'
    const fixture = readChainScopedFixture('TokenRankings', '1')
    expect(fixture).toBeTruthy()
  })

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

  it('matches generated GetRewards fixture basename hash', () => {
    process.env.CONNECT_RPC_USE_GENERATED_FIXTURES = 'true'
    const wire = new GetRewardsRequest({
      walletAddress: '0x0000000000000000000000000000000000000000',
      chainIds: [1],
    }).toJson() as Record<string, unknown>

    const fixture = readPoolsUnaryFixture('GetRewards', wire)
    expect(fixture).toBeTruthy()
  })

  it('matches generated GetPosition fixture basename hash', () => {
    process.env.CONNECT_RPC_USE_GENERATED_FIXTURES = 'true'
    const wire = GetPositionRequest.fromJson({
      chainId: 1,
      protocolVersion: 'PROTOCOL_VERSION_V2',
      pairAddress: '0xB4e16d0168e52d35CaCD2c6185b44281Ec28C9Dc',
      owner: '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045',
    }).toJson() as Record<string, unknown>

    const fixture = readPoolsUnaryFixture('GetPosition', wire)
    expect(fixture).toBeTruthy()
  })

  it('matches generated ListPositions fixture basename hash', () => {
    process.env.CONNECT_RPC_USE_GENERATED_FIXTURES = 'true'
    const wire = new ListPositionsRequest({
      address: '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045',
      chainIds: [1],
      pageSize: 20,
    }).toJson() as Record<string, unknown>

    const fixture = readPoolsUnaryFixture('ListPositions', wire)
    expect(fixture).toBeTruthy()
  })

  it('matches generated SearchTokens fixture basename hash', () => {
    process.env.CONNECT_RPC_USE_GENERATED_FIXTURES = 'true'
    const wire = SearchTokensRequest.fromJson({
      searchQuery: 'eth',
      chainIds: [1],
      searchType: 'TOKEN',
      page: 1,
      size: 20,
    }).toJson() as Record<string, unknown>

    const fixture = readPoolsUnaryFixture('SearchTokens', wire)
    expect(fixture).toBeTruthy()
  })
})

